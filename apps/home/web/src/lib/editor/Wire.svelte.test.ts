// Wire in the editor (#960, ADR 35 *Strings: Wire mode*): opening the Strings level enters Wire;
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
import { keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { DATASHEET, microInverterTyped } from "./modules.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] }),
};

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

/** The editor on the row of three, and `more`, its Strings level opened. */
async function wiring(more: readonly Operation[] = []): Promise<void> {
  keepOpening();
  fakeFrames();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: laid(more),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Strings", exact: true }));
}

afterEach(() => {
  realTimers();
  localStorage.clear();
});

test("the Strings level enters Wire, and the modules in no string are wired into a new string from the toolbar", async () => {
  await wiring();

  await expect
    .element(page.getByRole("button", { name: "Verdrahten" }))
    .toHaveAttribute("aria-pressed", "true");

  await userEvent.click(page.getByRole("button", { name: "3 Module ohne String" }));

  const toolbar = page.getByRole("toolbar", { name: "Verdrahten" });

  await expect.element(toolbar.getByRole("status")).toHaveTextContent("3 Module ausgewählt");

  await userEvent.click(toolbar.getByRole("button", { name: "In neuen String" }));

  await expect.element(page.getByRole("button", { name: "String 1 3 Module" })).toBeVisible();
  await expect.element(toolbar).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "3 Module ohne String" }))
    .not.toBeInTheDocument();
});

test("a face holding modules in no string is auto-strung from the Strings level", async () => {
  await wiring();
  await userEvent.click(
    page.getByRole("button", { name: "Dachfläche 1 automatisch verdrahten (3 Module)" }),
  );

  await expect.element(page.getByRole("button", { name: "String 1 3 Module" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Dachfläche 1 automatisch verdrahten (3 Module)" }))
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
