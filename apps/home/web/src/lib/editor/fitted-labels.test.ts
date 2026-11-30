/// <reference types="bun" />
// A selected optimizer's or micro-inverter's label says its type and how many modules it serves,
// a selected AC circuit's how many micro-inverters it holds and their AC rating (ADR 34, #974).
// Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- labels carry readings, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { labelNumbers } from "../../../../../../packages/builder/src/editor/label-numbers.ts";
import { microInverterTyped, optimizerTyped } from "./modules.harness.ts";
import { clickAt } from "./editor.harness.ts";
import { MIDDLES, onSouth, wiring } from "./wire.harness.ts";

/** Optimizer type 21 serving two, optimizer 22 on modules 15 and 16; micro-inverter type 23
 * serving one, micro-inverters 24 to 26 on modules 17 to 19; circuit 27 holding 24 and 25. */
const FITTED: readonly Operation[] = [
  optimizerTyped("P2", 2),
  { op: "attach", ids: [15, 16], type: 21 },
  microInverterTyped("M1"),
  { op: "attach", ids: [17, 18, 19], type: 23 },
  { op: "addAcCircuit", name: "Garage" },
  { op: "wire", ids: [24, 25], into: 27 },
];

/** What the one label shown says after `select` ran on the Strings level's editor: its name and
 * its numbers. */
function said(select: (editor: ReturnType<typeof wiring>["editor"]) => void) {
  const { editor } = wiring(FITTED);

  select(editor);

  const [label] = editor.view.labels.main?.labels ?? [];

  return label === undefined ? undefined : [label.says.name, labelNumbers(label.says)];
}

/** A click in Verdrahtung on module `id`'s place: it picks the optimizer or micro-inverter on it. */
const picked = (id: 15 | 19) => (editor: ReturnType<typeof wiring>["editor"]) => {
  editor.act("level.modules");
  editor.filter("verdrahtung");
  clickAt(editor, onSouth(MIDDLES[id]));
};

test("in Verdrahtung a selected optimizer's label says its type and its modules", () => {
  expect(said(picked(15))).toEqual(["Optimierer", ["Maker P2", "2 Module"]]);
});

test("in Verdrahtung a selected micro-inverter's label says its type and its module", () => {
  expect(said(picked(19))).toEqual(["Mikrowechselrichter", ["Maker M1", "1 Module"]]);
});

test("in Wire a picked AC circuit's label says its micro-inverters and their AC rating", () => {
  expect(
    said((editor) => {
      editor.select(27);
    }),
  ).toEqual(["AC-Kreis", ["2 Mikrowechselrichter", "AC 1600 W"]]);
});
