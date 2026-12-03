// Wire in the editor (#960, #1023, ADR 31, ADR 35 *Strings: Wire mode*): one drag across modules
// makes a string, which the action bar names with its count and cold voltage, offering another
// input and undo; opening the Strings level enters Wire;
// its last row selects the modules in no string, the toolbar says how many are to wire and wires
// them into a new string, which the level lists; a face holding modules in no string is
// auto-strung from the level; micro-inverters on no AC circuit are wired into a new one from the
// toolbar (#972). The controller's own cases are `wire.test.ts` and
// `wire-steps.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { fakeFrames, realTimers, settle } from "../motion/clock.harness.ts";
import { above, chooseLevel, keepOpening, onDesktop, onPage } from "./canvas.harness.ts";
import { holdDown, press, releaseAt } from "./pointer.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { DATASHEET, microInverterTyped } from "./modules.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] }),
};

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

/** An inverter whose profile lists two inputs. */
const DEYE = [{ id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [INPUT, INPUT] } }];

/** An inverter of 100 V at most: two modules of 43.96 V cold. */
const SMALL = [{ id: 1, name: "Klein", limits: { maxInputVoltage: 100, inputs: [INPUT] } }];

const INVERTERS = { deye: DEYE, small: SMALL } as const;

/** A gabled house round the origin with a row of three modules on its south face, 15 to 17, and
 * `more`. */
function laid(more: readonly Operation[] = []): string {
  const engine = openEngine(wasm);

  const operations: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [-5, -4],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 6,
    },
    { op: "addType", type: { kind: "module", ...DATASHEET } },
    { op: "layRow", face: 11, start: [-3, 2.5], end: [-0.6, 2.5] },
  ];

  for (const operation of [...operations, ...more]) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** The editor on the row of three, and `more`, its Strings level opened, over `inverter`. */
async function wiring(
  more: readonly Operation[] = [],
  inverter?: keyof typeof INVERTERS,
): Promise<void> {
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: laid(more),
    devices: inverter === undefined ? [] : INVERTERS[inverter],
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await chooseLevel("Strings");
}

/** The middle of module 15, 16 or 17 on the south face, which rises 0.75 m a metre north of its
 * eave at z 4. */
const middleOf = (x: number): [number, number] => onPage([x, 3 + (4 - 2.5) * 0.75, 2.5]);

afterEach(() => {
  realTimers();
  localStorage.clear();
});

test("a drag across the row makes a string, which the bar names with its count and cold voltage; its undo takes it back", async () => {
  await wiring();

  await press("mouse", [
    middleOf(-3),
    middleOf(-2.4),
    middleOf(-1.85),
    middleOf(-1.2),
    middleOf(-0.7),
  ]);

  await expect.element(page.getByRole("button", { name: /^String 1 3( ·|$)/u })).toBeVisible();

  const bar = page.getByRole("toolbar", { name: "Verdrahten" });

  await expect.element(bar.getByRole("status")).toHaveTextContent("String 1 · 3 Module · 132 V");
  // In the row above the view bar.
  expect(above(bar.element(), page.getByRole("group", { name: "Ansicht" }).element())).toBe(true);

  await userEvent.click(bar.getByRole("button", { name: "Rückgängig" }));

  await expect.element(bar).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "3 Module ohne String" })).toBeVisible();
});

test("a drag's chip counts the modules against the inverter's maximum, red past it; let go, the status line says what did not fit", async () => {
  await wiring([], "small");
  await holdDown("mouse", [
    middleOf(-3),
    middleOf(-2.4),
    middleOf(-1.85),
    middleOf(-1.2),
    middleOf(-0.7),
  ]);

  const chip = page.getByRole("status", { name: "Passt der String" });

  await expect.element(chip).toHaveTextContent("3 Module · 132 V von 100 V");
  await expect.element(chip).toHaveClass(/text-destructive/u);

  await releaseAt("mouse", middleOf(-0.7));

  await expect.element(chip).not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: /^String 1 2( ·|$)/u })).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Status" }))
    .toHaveTextContent("Passten nicht mehr, bleiben ohne String: 1");
});

test("a string drawn takes the inverter's first input, and the bar puts it on another", async () => {
  await wiring([], "deye");
  await press("mouse", [middleOf(-3), middleOf(-2.4), middleOf(-1.85)]);

  const bar = page.getByRole("toolbar", { name: "Verdrahten" });

  await userEvent.click(bar.getByRole("button", { name: "Eingang 1" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Eingang 2" }));

  await expect.element(bar.getByRole("button", { name: "Eingang 2" })).toBeVisible();
});

test("on a phone Wire asks for a roof view first", async () => {
  await page.viewport(414, 896);
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: laid(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Inspektor aufziehen" }));
  await chooseLevel("Strings");
  // Pulled down again: the lower zones show over the canvas.
  await userEvent.click(page.getByRole("button", { name: "Inspektor aufziehen" }));

  await expect
    .element(page.getByRole("group", { name: "Status" }).getByRole("status"))
    .toHaveTextContent(
      "Zum Verdrahten eine Dachansicht öffnen: unter Module die Dachfläche antippen, dann ⋯ → Dachansicht.",
    );
});

test("on a phone the roof view the prompt asks for is opened from a face's ⋯ and kept into Wire", async () => {
  await page.viewport(414, 896);
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: laid(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await chooseLevel("Module");

  // A tap on the south roof face selects it; the peek's ⋯ offers its roof view.
  await press("mouse", [onPage([2, 3 + 1.5 * 0.75, 2.5])]);
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Dachansicht" }));
  await chooseLevel("Strings");

  // The roof view stays with the level: Wire has what it asked for.
  await expect.element(page.getByRole("button", { name: "Zurück" })).toBeVisible();
  expect(
    page
      .getByText(
        "Zum Verdrahten eine Dachansicht öffnen: unter Module die Dachfläche antippen, dann ⋯ → Dachansicht.",
      )
      .query(),
  ).toBeNull();
});

test("the Strings level enters Wire, and the modules in no string are wired into a new string from the toolbar", async () => {
  await wiring();

  await expect.element(page.getByRole("radio", { name: "Verdrahten" })).toBeChecked();

  await userEvent.click(page.getByRole("button", { name: "3 Module ohne String" }));

  const toolbar = page.getByRole("toolbar", { name: "Verdrahten" });

  await expect.element(toolbar.getByRole("status")).toHaveTextContent("3 Module ausgewählt");
  expect(above(toolbar.element(), page.getByRole("group", { name: "Ansicht" }).element())).toBe(
    true,
  );

  await userEvent.click(toolbar.getByRole("button", { name: "In neuen String" }));

  await expect.element(page.getByRole("button", { name: /^String 1 3( ·|$)/u })).toBeVisible();
  await expect.element(toolbar).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "3 Module ohne String" }))
    .not.toBeInTheDocument();
});

test("a face holding modules in no string is auto-strung from the Strings level", async () => {
  await wiring();
  await userEvent.click(page.getByRole("button", { name: "Automatisch verdrahten", exact: true }));

  await expect.element(page.getByRole("button", { name: /^String 1 3( ·|$)/u })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Automatisch verdrahten", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test("the micro-inverters on no AC circuit are selected from the Strings level and wired into a new circuit from the toolbar", async () => {
  // Micro-inverter type 18, on each module of the row.
  await wiring([microInverterTyped("M1"), { op: "attach", ids: [15, 16, 17], type: 18 }]);

  await userEvent.click(page.getByRole("button", { name: "3 Mikrowechselrichter ohne AC-Kreis" }));

  const toolbar = page.getByRole("toolbar", { name: "Verdrahten" });

  await expect
    .element(toolbar.getByRole("status"))
    .toHaveTextContent("3 Mikrowechselrichter ausgewählt");

  await userEvent.click(toolbar.getByRole("button", { name: "In neuen AC-Kreis" }));

  await expect
    .element(page.getByRole("button", { name: "AC 1 3 Mikrowechselrichter" }))
    .toBeVisible();
  await expect.element(toolbar).not.toBeInTheDocument();
});

test("a string drawn with every input taken: the warning stands under its row, not in the status line", async () => {
  await wiring([{ op: "layRow", face: 11, start: [1, 2.5], end: [2.2, 2.5] }], "small");
  await press("mouse", [middleOf(-3), middleOf(-1.8)]);
  await press("mouse", [middleOf(1), middleOf(2.2)]);

  const none = page.getByText("Kein Eingang des Wechselrichters ist frei.");

  await expect.element(page.getByRole("button", { name: /^String 2/u })).toBeVisible();
  await expect.element(none).toBeVisible();
  expect(none.element().closest("[role=group]")?.getAttribute("aria-label")).not.toBe("Status");
});
