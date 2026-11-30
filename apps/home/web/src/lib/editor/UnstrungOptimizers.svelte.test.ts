// The Strings level's row of optimizers on modules in no string (ADR 34, #910): it counts them,
// with the limits they are over beneath, and stands only where there are any. The controller's
// own case is `optimizers.test.ts`.
import "../../app.css";
import { expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorStrings from "../../../../../../packages/builder/src/editor/EditorStrings.svelte";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";
import { setLocale } from "../../../../../../packages/builder/src/paraglide/runtime.js";

const NONE: Wiring = {
  inverters: [],
  onNoInput: [],
  strings: [],
  devices: [],
  types: [],
  unwired: [15, 16],
  unwiredFaces: [],
  unstrungOptimizers: [],
  circuits: [],
  unwiredMicroInverters: [],
};

const UNSTRUNG = {
  ...NONE,
  unstrungOptimizers: [21],
  unstrungOptimizerChecks: [
    { code: "optimizer_over_input_voltage", ids: [21], figure: 88.2, limit: 80 },
  ],
} as const satisfies Wiring;

const shown = (wiring: Wiring) =>
  render(EditorStrings, { wiring, onact: () => {}, onenter: () => {}, onselect: () => {} });

test("optimizers on modules in no string have a row of their own with their lines", async () => {
  await shown(UNSTRUNG);

  await expect.element(page.getByText("1 Optimierer an Modulen ohne String")).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Optimierer: Leerlaufspannung seiner Module je Eingang bei −10 °C: 88,2 V, über seinem Maximum von 80,0 V.",
      ),
    )
    .toBeVisible();
});

test("the row reads in English too", async () => {
  onTestFinished(() => setLocale("de", { reload: false }));
  await setLocale("en", { reload: false });
  await shown(UNSTRUNG);

  await expect.element(page.getByText("1 optimizers on modules in no string")).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Optimizer: its modules' open-circuit voltage per input at −10 °C: 88.2 V, over its maximum of 80.0 V.",
      ),
    )
    .toBeVisible();
});

test("without optimizers on modules in no string the level has no such row", async () => {
  await shown(NONE);

  await expect.element(page.getByText("2 Module ohne String")).toBeVisible();
  await expect.element(page.getByText("Optimierer an Modulen ohne String")).not.toBeInTheDocument();
});
