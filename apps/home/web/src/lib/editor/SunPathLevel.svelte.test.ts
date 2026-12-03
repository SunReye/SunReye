// The sun path in the Ertrag level's inspector (ADR 37 *Sun path*, #1002), through the editor: a
// picked module's and a picked roof face's, none on another level and none for a viewer, who has
// no place. The chart itself is `SunPath.svelte.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm } from "@sunreye/builder/editor";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { chooseLevel, keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { house } from "./sun-house.harness.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";

const wasm = await fetchWasm();

onDesktop();

afterEach(() => {
  localStorage.clear();
});

async function opened(level: "Ertrag" | "Module", located = true) {
  keepOpening();
  await render(Editor, {
    wasm,
    store: { save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }) },
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    document: house(),
    refusal: (code: string) => code,
    ...(located && {
      timed: { place: { latitude: 52.52, longitude: 13.38 }, zone: "Europe/Berlin" },
    }),
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await chooseLevel(level);
}

/** Presses the south roof at `point`, seen from the opening camera. */
async function pressAt(point: readonly [number, number, number]) {
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const [x, y] = pixelOf(OPENING, canvas, point) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);
}

test("a module picked in Ertrag shows its sun path, a roof face its own from the centre", async () => {
  await opened("Ertrag");

  // The third module, then the bare slope beyond the row.
  await pressAt([4.9, 4.5, 6.5]);
  await expect.element(page.getByText("vom Modul aus gesehen")).toBeVisible();
  await expect.element(page.getByRole("application", { name: /Sonnenbahn/u })).toBeVisible();
  // Ertrag's page takes no typed value and has no "⋯" (ADR 35 *Ertrag's pages*, #1028).
  await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Mehr" })).not.toBeInTheDocument();

  await pressAt([8.5, 5.5, 5.5]);
  await expect.element(page.getByText("von der Mitte der Dachfläche aus gesehen")).toBeVisible();
  await expect.element(page.getByText("vom Modul aus gesehen")).not.toBeInTheDocument();
});

test("another level shows no sun path", async () => {
  await opened("Module");
  await pressAt([4.9, 4.5, 6.5]);

  await expect.element(page.getByText("Sonnenbahn", { exact: true })).not.toBeInTheDocument();
});

test("without a place, as for a viewer, a picked module has no sun path in Ertrag", async () => {
  await opened("Ertrag", false);
  await pressAt([4.9, 4.5, 6.5]);

  // The module is picked: its page waits for the run.
  await expect
    .poll(() => page.getByRole("status").element().textContent)
    .toContain("Wird berechnet");
  await expect.element(page.getByText("Sonnenbahn", { exact: true })).not.toBeInTheDocument();
});
