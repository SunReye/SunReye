// The Strings level (#959, #960, #989, #1027): each string under its inverter input with colour,
// count and cold voltage, a string on no input under "Ohne Eingang"; a row selects its string and
// nothing unfolds (the modules in no string are `StringsUnwired.svelte.test.ts`); the AC circuits
// beside them (#972), and the limits they are over (#973). The controller's own cases
// are `strings.test.ts` and `wire-steps.test.ts`.
import "../../app.css";
import { expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorStrings from "../../../../../../packages/builder/src/editor/EditorStrings.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";
import { setLocale } from "../../../../../../packages/builder/src/paraglide/runtime.js";

const SOUTH = {
  id: 3,
  colour: "var(--chart-1)",
  count: 16,
  values: {
    kind: "string",
    name: "Süd",
    device: 1,
    input: 1,
    loss: 0,
    count: 16,
    modules: [],
    coldVoltage: 612.4,
  },
} as const;

const NEW = {
  id: 4,
  colour: "var(--chart-2)",
  values: { kind: "string", name: "Neu", loss: 0, modules: [] },
} as const;

const WIRING: Wiring = {
  inverters: [
    {
      device: 1,
      name: "Deye",
      inputs: [
        { input: 1, strings: [SOUTH] },
        { input: 2, strings: [] },
      ],
    },
  ],
  onNoInput: [NEW],
  strings: [SOUTH, NEW],
  devices: [{ id: 1, name: "Deye", inputs: 2 }],
  types: [],
  unwired: [],
  unwiredFaces: [],
  unstrungOptimizers: [],
  circuits: [],
  unwiredMicroInverters: [],
};

/** What the level was asked for: its entries, the rows clicked and its actions. */
function rendered(wiring: Wiring) {
  const entered: Entry[] = [];
  const selected: number[] = [];
  const acted: string[] = [];

  const shown = render(EditorStrings, {
    wiring,
    marked: [],
    onact: (action: string) => {
      acted.push(action);
    },
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
    onselect: (id: number) => {
      selected.push(id);
    },
  });

  return { entered, selected, acted, shown };
}

test("each input holding strings lists them under its inverter, with colour, count and cold voltage, and a string on no input apart", async () => {
  const { entered, shown } = rendered(WIRING);

  await shown;
  await expect.element(page.getByRole("heading", { name: "Deye · Eingang 1" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Süd 16 · 612 V" })).toBeVisible();
  // An input with no string takes no room.
  await expect
    .element(page.getByRole("heading", { name: "Deye · Eingang 2" }))
    .not.toBeInTheDocument();
  await expect.element(page.getByRole("heading", { name: "Ohne Eingang" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Neu", exact: true })).toBeVisible();
  expect(entered).toEqual([]);
});

test("a string's row selects it and nothing unfolds; no button adds a string", async () => {
  const { selected, shown } = rendered({ ...WIRING, picked: 3 });

  await shown;
  await page.getByRole("button", { name: "Süd 16 · 612 V" }).click();

  expect(selected).toEqual([3]);
  await expect.element(page.getByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "String hinzufügen" }))
    .not.toBeInTheDocument();
});

const OVER = {
  ...SOUTH,
  checks: [
    {
      code: "over_maximum_voltage",
      ids: [3],
      device: 1,
      input: 1,
      figure: 835.299_66,
      limit: 800,
    },
  ],
} as const;

const ON_NO_INPUT = {
  ...NEW,
  checks: [{ code: "on_no_input", ids: [4] }],
} as const;

/** The level with a string over its inverter's maximum, two in parallel of unequal length, and
 * one on no input. */
const CHECKED: Wiring = {
  ...WIRING,
  inverters: [
    {
      device: 1,
      name: "Deye",
      inputs: [
        {
          input: 1,
          strings: [OVER],
          checks: [{ code: "unequal_strings", ids: [3, 5], device: 1, input: 1 }],
        },
        { input: 2, strings: [] },
      ],
    },
  ],
  onNoInput: [ON_NO_INPUT],
  strings: [OVER, ON_NO_INPUT, { ...SOUTH, id: 5, count: 15 }],
};

test("a string over a limit shows a line beside it, an input over one a line beside the input, naming figure and limit", async () => {
  await rendered(CHECKED).shown;

  const over =
    "Leerlaufspannung bei −10 °C: 835,3 V, über der maximalen Eingangsspannung des Wechselrichters von 800,0 V.";

  await expect.element(page.getByText(over)).toBeVisible();
  await expect
    .element(page.getByText("Die parallelen Strings haben verschieden viele Module: 16, 15."))
    .toBeVisible();
  await expect
    .element(page.getByText("Auf keinem Eingang: Seine Leistung zählt für keinen."))
    .toBeVisible();
});

const GARAGE = {
  id: 25,
  colour: "var(--chart-1)",
  count: 2,
  modules: [17, 15],
  values: { kind: "acCircuit", name: "Garage", microInverters: [24, 22] },
} as const;

test("the AC circuits list beside the strings with colour and count, a row selects its circuit and nothing unfolds, and the micro-inverters on none are selected", async () => {
  const { entered, selected, acted, shown } = rendered({
    ...WIRING,
    circuits: [GARAGE],
    unwiredMicroInverters: [23],
    picked: 25,
  });

  await shown;
  await expect.element(page.getByRole("heading", { name: "AC-Kreise" })).toBeVisible();
  await page.getByRole("button", { name: /^Garage\b.*2 Mikrowechselrichter/u }).click();

  // Its name and deletion are its page's and its menu's, not the list's.
  await expect.element(page.getByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Garage löschen" }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "1 Mikrowechselrichter ohne AC-Kreis" }).click();
  await page.getByRole("button", { name: "AC-Kreis hinzufügen" }).click();

  expect(selected).toEqual([25]);
  expect(acted).toEqual(["wire.unwiredMicroInverters"]);
  expect(entered).toEqual([{ addAcCircuit: "AC 2" }]);
});

test("a plant without micro-inverters shows no AC circuits", async () => {
  await rendered(WIRING).shown;

  await expect.element(page.getByRole("heading", { name: "AC-Kreise" })).not.toBeInTheDocument();
});

const OPTIMIZED = {
  ...SOUTH,
  checks: [
    { code: "optimizer_over_input_voltage", ids: [3, 20], figure: 87.926_28, limit: 87.9 },
    { code: "optimizer_over_input_current", ids: [3, 20], figure: 13.92, limit: 13.5 },
    { code: "optimizer_over_input_power", ids: [3, 20], figure: 880.128, limit: 800 },
  ],
} as const;

test("an optimizer over its input limits shows a line beside its string for each, naming figure and limit", async () => {
  await rendered({
    ...WIRING,
    inverters: [{ device: 1, name: "Deye", inputs: [{ input: 1, strings: [OPTIMIZED] }] }],
    strings: [OPTIMIZED, NEW],
  }).shown;

  const lines = [
    "Optimierer: Leerlaufspannung seiner Module je Eingang bei −10 °C: 87,9 V, über seinem Maximum von 87,9 V.",
    "Optimierer: Kurzschlussstrom seiner Module: 13,9 A, über seinem Maximum von 13,5 A.",
    "Optimierer: Leistung seiner Module: 880,1 W, über seinem Maximum von 800,0 W.",
  ];

  await Promise.all(lines.map((line) => expect.element(page.getByText(line)).toBeVisible()));
});

const CIRCUIT_OVER = {
  ...GARAGE,
  count: 3,
  checks: [
    { code: "micro_inverter_over_input_voltage", ids: [25, 24], figure: 44.874_5, limit: 44.8 },
    { code: "micro_inverter_over_input_current", ids: [25, 24], figure: 13.92, limit: 13 },
    { code: "micro_inverter_over_input_current", ids: [25, 22], figure: 12.5, limit: 12 },
    { code: "micro_inverter_under_start_voltage", ids: [25, 24], figure: 44.874_5, limit: 45 },
    { code: "micro_inverter_under_window", ids: [25, 24], figure: 29.869, limit: 30 },
    { code: "micro_inverter_over_window", ids: [25, 24], figure: 37.213, limit: 37 },
    { code: "over_circuit_count", ids: [25], figure: 3, limit: 2 },
  ],
} as const;

const ON_NONE = {
  ...WIRING,
  circuits: [CIRCUIT_OVER],
  unwiredMicroInverters: [23],
  unwiredMicroInverterChecks: [{ code: "micro_inverter_on_no_circuit", ids: [23] }],
} as const satisfies Wiring;

test("micro-inverters and a circuit over their limits show a line beside the circuit for each, naming figure and limit", async () => {
  await rendered(ON_NONE).shown;

  const lines = [
    "1 × Mikrowechselrichter (Nr. 1): Leerlaufspannung seiner Module je Eingang bei −10 °C: 44,9 V, über dem Maximum des Eingangs von 44,8 V.",
    "1 × Mikrowechselrichter (Nr. 1): Kurzschlussstrom seiner Module: 13,9 A, über dem Maximum des Eingangs von 13,0 A.",
    "1 × Mikrowechselrichter (Nr. 2): Kurzschlussstrom seiner Module: 12,5 A, über dem Maximum des Eingangs von 12,0 A.",
    "1 × Mikrowechselrichter (Nr. 1): Leerlaufspannung je Eingang bei −10 °C: 44,9 V, unter der Startspannung des Eingangs von 45,0 V.",
    "1 × Mikrowechselrichter (Nr. 1): MPP-Spannung je Eingang bei 70 °C Zelltemperatur: 29,9 V, unter dem MPP-Bereich des Eingangs ab 30,0 V.",
    "1 × Mikrowechselrichter (Nr. 1): MPP-Spannung je Eingang bei −10 °C: 37,2 V, über dem MPP-Bereich des Eingangs bis 37,0 V.",
    "3 Mikrowechselrichter auf dem AC-Kreis, mehr als die 2, die ihre Typen zulassen.",
    "1 × Mikrowechselrichter auf keinem AC-Kreis: Die Leistung zählt für keinen.",
  ];

  await Promise.all(lines.map((line) => expect.element(page.getByText(line)).toBeVisible()));
});

test("the circuit's lines read in English too", async () => {
  onTestFinished(() => setLocale("de", { reload: false }));
  await setLocale("en", { reload: false });
  await rendered(ON_NONE).shown;

  const lines = [
    "1 × micro-inverter (no. 1): its modules' open-circuit voltage per input at −10 °C: 44.9 V, over the input's maximum of 44.8 V.",
    "3 micro-inverters on the circuit, over the 2 their types allow.",
    "1 × micro-inverter on no AC circuit: the power is counted for none.",
  ];

  await Promise.all(lines.map((line) => expect.element(page.getByText(line)).toBeVisible()));
});
