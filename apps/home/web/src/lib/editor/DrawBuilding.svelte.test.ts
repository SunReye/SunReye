// Gebäude zeichnen on a canvas (ADR 31, amended 2026-12-02): the status line says what each click
// sets, and the value box takes a typed length while the pointer moves on over the canvas. The
// controller's own cases are in `editor.test.ts`.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor } from "@sunreye/builder/editor";
import { settle } from "../motion/clock.harness.ts";
import { keeping, onCanvas, onDesktop, played, wasm } from "./canvas.harness.ts";

onDesktop();

const refusal = (code: string): string => code;

const FILTERS = [{ name: "dach", pickable: ["building"], modes: ["select", "rectangle"] }] as const;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/** The mouse at a share of the canvas's width and height: moved there, or clicked. */
async function mouse(across: number, down: number, click = false): Promise<void> {
  const [x, y] = onCanvas(across, down);
  const left = { button: "left", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { x, y, type: "mouseMoved" });

  if (!click) return;

  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mouseReleased" });
}

test("the status line says what each click sets, and a typed wall holds while the pointer moves", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  const status = page.getByRole("status");

  await userEvent.keyboard("b");
  await expect.element(status).toHaveTextContent("Erste Ecke setzen");

  await mouse(0.4, 0.6, true);
  await expect.element(status).toHaveTextContent("Wand ziehen");

  await mouse(0.6, 0.6);

  const box = page.getByRole("group", { name: "Werte" });
  const length = box.getByLabelText(/^Länge/u);

  await expect.element(length).toBeVisible();
  await userEvent.click(length);
  await userEvent.clear(length);
  await userEvent.keyboard("7");
  // The pointer crosses the canvas: what is being typed stays.
  await mouse(0.7, 0.5);
  await expect.element(length).toHaveValue("7");

  await userEvent.keyboard("{Tab}");
  await expect.element(box.getByLabelText(/^Richtung/u)).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(status).toHaveTextContent("Tiefe setzen");
  await expect.element(box.getByLabelText(/^Tiefe/u)).toBeVisible();
});
