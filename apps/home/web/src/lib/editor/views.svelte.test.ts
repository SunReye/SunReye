// The editor's views on the page (#927, #1020): the view bar at the bottom centre beside the
// status line, with the compass, the 3D/2D switch and the views' button, its menu closed until
// asked for; and the Plan and the 3D camera side by side without the switch. The
// cameras' own cases are `cameras.test.ts` and `views.test.ts`; nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { settle } from "../motion/clock.harness.ts";
import { above, middleOf, onDesktop, stored } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
};

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

const refusal = (code: string): string => code;

/** Move, which asks for an object: the status line says so. */
const MOVING = [{ name: "dach", pickable: ["part"], modes: ["select", "move"] }] as const;

async function asked(): Promise<void> {
  await userEvent.click(page.getByRole("button", { name: "Verschieben" }));
  await expect.element(page.getByText("Wähle ein Objekt aus.")).toBeVisible();
}

afterEach(() => {
  // The views are kept per browser: each test opens on its own.
  localStorage.clear();
});

test("the view bar holds the compass, the 3D/2D switch and the presets in 3D; in 2D only the compass turns it", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  const bar = page.getByRole("group", { name: "Ansicht" });
  const views = bar.getByRole("button", { name: "Ansichten" });

  await expect.element(bar.getByRole("button", { name: "Kompass: Norden oben" })).toBeVisible();
  // Closed until asked for.
  await expect.element(page.getByRole("menuitem", { name: "Isometrisch" })).not.toBeInTheDocument();
  await expect.element(bar.getByRole("radio", { name: "3D" })).toBeChecked();

  await userEvent.click(views);

  await expect.element(page.getByRole("menuitem", { name: "Norden" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Isometrisch" })).toBeVisible();

  await userEvent.keyboard("{Escape}");
  await userEvent.click(bar.getByRole("radio", { name: "2D" }));

  await expect.element(bar.getByRole("radio", { name: "2D" })).toBeChecked();
  // "Norden oben" left the menu for the compass, and the Plan camera has no presets.
  await expect.element(views).not.toBeInTheDocument();
  await expect.element(bar.getByRole("button", { name: "Kompass: Norden oben" })).toBeVisible();
  // The camera shown is kept for the next visit.
  expect(localStorage.getItem("sunreye.editor.views.one")).toContain('"look":"plan"');
});

test("a click on the compass flies the camera north up, and its needle points up", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  const compass = page.getByRole("button", { name: "Kompass: Norden oben" });
  const needle = () => compass.element().querySelector("svg")?.style.rotate;

  // The opening camera, isometric from the south-west, draws north up and to the right: at
  // atan(1 / sin 35.26°) = 60° clockwise from up.
  expect(needle()).toBe("60deg");

  await userEvent.click(compass);
  await settle(
    () => localStorage.getItem("sunreye.editor.views.one")?.includes('"azimuth":0') === true,
  );

  expect(needle()).toBe("0deg");
});

test("the view bar stands at the bottom centre, beside the status line", async () => {
  await render(Editor, { wasm, store, filters: MOVING, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await asked();

  const bar = page.getByRole("group", { name: "Ansicht" }).element();
  const status = page.getByRole("group", { name: "Status" }).element();
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();

  expect(middleOf(bar)[0]).toBeCloseTo(canvas.left + canvas.width / 2, -1);
  expect(canvas.bottom - bar.getBoundingClientRect().bottom).toBeLessThan(24);
  // One row: the status line left of the bar, level with it.
  expect(status.getBoundingClientRect().right).toBeLessThanOrEqual(
    bar.getBoundingClientRect().left,
  );
  expect(Math.abs(middleOf(status)[1] - middleOf(bar)[1])).toBeLessThan(8);
});

test("on a narrow canvas the status line goes above the view bar", async () => {
  // A portrait tablet: not a phone, its canvas the screen's width, too narrow for the row.
  await page.viewport(700, 900);
  // A house stands: the sheet opens pulled down, not on the templates.
  await render(Editor, { wasm, store, filters: MOVING, refusal, document: stored() });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await asked();

  const bar = page.getByRole("group", { name: "Ansicht" }).element();
  const status = page.getByRole("group", { name: "Status" }).element();

  expect(above(status, bar)).toBe(true);
});

test("the views' menu is a canvas chip: it does not blur the canvas", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Ansichten" }));
  await expect.element(page.getByRole("menuitem", { name: "Norden" })).toBeVisible();

  const menu = document.querySelector('[data-slot="dropdown-menu-content"]');

  if (menu === null) throw new Error("the overlay is not open");

  expect(getComputedStyle(menu).backdropFilter).toBe("none");
});

test("Space on a focused button presses it: it holds no pan", async () => {
  let saves = 0;

  const counting: Store = {
    save: () => {
      saves += 1;

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };

  await render(Editor, { wasm, store: counting, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  page.getByRole("button", { name: "Speichern" }).element().focus();
  await userEvent.keyboard(" ");

  await expect.poll(() => saves).toBe(1);
});

test("Enter on a focused button presses it, where Roof from lines would take Enter", async () => {
  let saves = 0;

  const counting: Store = {
    save: () => {
      saves += 1;

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };

  const drawing = [
    { name: "dach", pickable: ["part"], modes: ["select", "roofFromLines"] },
  ] as const;

  await render(Editor, { wasm, store: counting, filters: drawing, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  page.getByRole("button", { name: "Speichern" }).element().focus();
  await userEvent.keyboard("{Enter}");

  await expect.poll(() => saves).toBe(1);
});

test("side by side, the Plan and the 3D camera are two canvases, each with its view bar, and the switch is gone", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal, cameras: "both" });
  await settle(() => page.getByRole("toolbar").query() !== null);

  expect(page.getByLabelText("Gebäude-Editor").all()).toHaveLength(2);
  expect(page.getByRole("group", { name: "Ansicht" }).all()).toHaveLength(2);
  // The presets are the 3D camera's.
  expect(page.getByRole("button", { name: "Ansichten" }).all()).toHaveLength(1);
  await expect.element(page.getByRole("radio", { name: "2D" })).not.toBeInTheDocument();
});
