// The Strings level's lines for devices (ADR 34, #910): a row of optimizers on modules in no
// string counts them, with the limits they are over beneath, and stands only where there are any;
// micro-inverters alike over one limit make one line that counts them and numbers them as their
// circuit orders them. The controller's own cases are `optimizers.test.ts` and
// `ac-circuits.test.ts`.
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
  render(EditorStrings, {
    wiring,
    marked: [],
    onact: () => {},
    onenter: () => {},
    onselect: () => {},
  });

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

/** Circuit 25 holding micro-inverters 24 and 22, in that order; 23 is on none. */
const GARAGE = {
  id: 25,
  colour: "var(--chart-1)",
  count: 2,
  modules: [17, 15],
  values: { kind: "acCircuit", name: "Garage", microInverters: [24, 22] },
} as const;

const current = { code: "micro_inverter_over_input_current", figure: 13.92, limit: 13 } as const;

const ALIKE = {
  ...NONE,
  circuits: [
    {
      ...GARAGE,
      checks: [
        { ...current, ids: [25, 22, 24] },
        { code: "micro_inverter_over_window", ids: [25, 22], figure: 37.213, limit: 37 },
      ],
    },
  ],
  unwiredMicroInverters: [23, 26],
  unwiredMicroInverterChecks: [{ code: "micro_inverter_on_no_circuit", ids: [23, 26] }],
} as const satisfies Wiring;

test("micro-inverters alike over one limit make one line that counts them and numbers them as their circuit orders them", async () => {
  await shown(ALIKE);

  const lines = [
    "2 × Mikrowechselrichter (Nr. 1, 2): Kurzschlussstrom seiner Module: 13,9 A, über dem Maximum des Eingangs von 13,0 A.",
    "1 × Mikrowechselrichter (Nr. 2): MPP-Spannung je Eingang bei −10 °C: 37,2 V, über dem MPP-Bereich des Eingangs bis 37,0 V.",
    "2 × Mikrowechselrichter auf keinem AC-Kreis: Die Leistung zählt für keinen.",
  ];

  await Promise.all(lines.map((line) => expect.element(page.getByText(line)).toBeVisible()));
});

test("the micro-inverters' lines read in English too", async () => {
  onTestFinished(() => setLocale("de", { reload: false }));
  await setLocale("en", { reload: false });
  await shown(ALIKE);

  const lines = [
    "2 × micro-inverter (no. 1, 2): its modules' short-circuit current: 13.9 A, over the input's maximum of 13.0 A.",
    "2 × micro-inverter on no AC circuit: the power is counted for none.",
  ];

  await Promise.all(lines.map((line) => expect.element(page.getByText(line)).toBeVisible()));
});
