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

const FILTERS = [
  { name: "dach", pickable: ["building"], modes: ["select", "rectangle", "line", "roofFromLines"] },
] as const;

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

test("the status line says what each click sets, and a digit typed starts the wall's length", async () => {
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
  const [length, direction] = [box.getByLabelText(/^Länge/u), box.getByLabelText(/^Richtung/u)];

  await expect.element(length).toBeVisible();

  const field = direction.element();
  const pointed = field instanceof HTMLInputElement ? field.value : "";

  expect(pointed).not.toBe("");

  // No mouse on the way to the box: the wall keeps the direction pointed.
  await userEvent.keyboard("7");
  await expect.element(length).toHaveFocus();
  await expect.element(length).toHaveValue("7");
  // The pointer crossing the canvas writes over nothing being typed.
  await mouse(0.7, 0.5);
  await expect.element(length).toHaveValue("7");
  await expect.element(direction).toHaveValue(pointed);

  await userEvent.keyboard("{Tab}");
  await expect.element(direction).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(status).toHaveTextContent("Tiefe setzen");
  await expect.element(box.getByLabelText(/^Tiefe/u)).toBeVisible();
});

test("a digit typed and then a click instead of Enter leaves the next wall's values live", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  await userEvent.keyboard("b");
  await mouse(0.3, 0.6, true);
  await mouse(0.5, 0.6);
  await userEvent.keyboard("9");
  // The wall's end and the depth clicked: the building stands.
  await mouse(0.5, 0.6, true);
  await mouse(0.5, 0.7, true);
  await expect.element(page.getByText("Erste Ecke setzen")).toBeVisible();

  await mouse(0.2, 0.8, true);
  await mouse(0.3, 0.8);

  await expect
    .element(page.getByRole("group", { name: "Werte" }).getByLabelText(/^Länge/u))
    .not.toHaveValue("9");
});

test("Freies Dach zeichnen says what each step waits for, in Line and in Roof from lines", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  // The save dot is a status too: the line is the Status group.
  const status = page.getByRole("group", { name: "Status" });
  const says = (text: string) => expect.poll(() => status.element().textContent).toContain(text);

  await userEvent.keyboard("l");
  await says("Ersten Punkt setzen");

  await mouse(0.4, 0.6, true);
  await says("Nächsten Punkt setzen");

  await mouse(0.6, 0.6, true);
  await mouse(0.6, 0.4);
  await says("Nächsten Punkt setzen");

  await userEvent.keyboard("{Escape}");
  await says("Ersten Punkt setzen");

  await userEvent.keyboard("f");
  await says("Umriss antippen");
});
