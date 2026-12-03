// Gebäude zeichnen on a canvas (ADR 31, amended 2026-12-02): the status line says what each click
// sets, and the value box takes a typed length while the pointer moves on over the canvas. The
// controller's own cases are in `editor.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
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

test("a building just drawn has its pictured roofs and First drehen in a chip, one pressed reshapes it, and the next click takes the chip away", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  await userEvent.keyboard("b");
  await mouse(0.3, 0.6, true);
  await mouse(0.5, 0.6, true);
  await mouse(0.5, 0.7, true);

  const chip = page.getByRole("toolbar", { name: "Dachform" });

  await expect.element(chip.getByRole("radio", { name: "Satteldach" })).toBeChecked();

  await userEvent.click(chip.getByRole("radio", { name: "Walmdach" }));

  await expect.element(chip.getByRole("radio", { name: "Walmdach" })).toBeChecked();
  // Each roof by its picture, as on the building's page.
  expect(
    chip.getByRole("radio", { name: "Pultdach" }).element().querySelector("svg"),
  ).not.toBeNull();

  // First drehen turns the ridge; a roof without one cannot be turned.
  const turn = chip.getByRole("button", { name: "First drehen" });

  await expect.element(turn).toBeDisabled();
  await userEvent.click(chip.getByRole("radio", { name: "Satteldach" }));
  await expect.element(turn).toBeEnabled();

  await userEvent.click(turn);
  await expect.element(chip.getByRole("radio", { name: "Satteldach" })).toBeChecked();

  await mouse(0.2, 0.8, true);

  await expect.element(page.getByRole("toolbar", { name: "Dachform" })).not.toBeInTheDocument();
});

test("a digit typed and then Esc leaves the next wall's values live", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  await userEvent.keyboard("b");
  await mouse(0.3, 0.6, true);
  await mouse(0.5, 0.6);
  await userEvent.keyboard("9{Escape}");

  await mouse(0.2, 0.8, true);
  await mouse(0.3, 0.8);

  await expect
    .element(page.getByRole("group", { name: "Werte" }).getByLabelText(/^Länge/u))
    .not.toHaveValue("9");
});

/** Types `keys` into the value box, which a digit focuses, and takes them with Enter. */
async function typed(keys: string): Promise<void> {
  await userEvent.keyboard(`${keys}{Enter}`);
}

test("a rectangle typed onto the house's west wall asks, and Hinzufügen joins it", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();
  await userEvent.keyboard("b");

  // The house: 6 m east from the click, 4 m towards the pointer.
  await mouse(0.5, 0.5, true);
  await mouse(0.6, 0.5);
  await typed("6{Tab}90");
  await mouse(0.55, 0.7);
  await typed("4");
  await expect.element(page.getByText("Erste Ecke setzen")).toBeVisible();

  // From its first corner along its west wall, then 3 m west.
  await mouse(0.5, 0.5, true);
  await mouse(0.5, 0.6);
  await typed("4{Tab}180");
  await mouse(0.3, 0.55);
  await typed("3");

  const asked = page.getByRole("toolbar", { name: "Zum Haus hinzufügen?" });

  await expect.element(asked).toBeVisible();
  await asked.getByRole("button", { name: "Hinzufügen" }).click();
  await expect.element(asked).not.toBeInTheDocument();
  await expect.element(page.getByText("Erste Ecke setzen")).toBeVisible();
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
