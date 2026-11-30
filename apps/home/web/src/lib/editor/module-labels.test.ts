/// <reference types="bun" />
// A selected module's label says its string and its place in the wiring order; a string picked on
// the Strings level has one that says its module count and its cold open-circuit voltage
// (#961, ADR 32 *Labels*). Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a label's values carry typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf, shownAt } from "./editor.harness.ts";
import { labelNumbers } from "../../../../../../packages/builder/src/editor/label-numbers.ts";
import { MIDDLES, onSouth, ROWS } from "./wire.harness.ts";

/** Where a module's label's object shows, as every label's does: over its middle at the height of
 * its top edge, which is 1.2423 m across the plan from its lower edge on the 45° roof. */
const topOf = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - (z - 0.6212),
  z,
];

/** The south roof's modules 16, 15 and 17 wired, in that order, into string 21, which is the
 * first made: "String 1". Module 18 is in none. */
function wired(): ReturnType<typeof bench> {
  return bench(documentOf(...ROWS, { op: "wire", ids: [16, 15, 17], into: "new" }));
}

test("in Select a selected module's label says its string and its place in the wiring order", () => {
  const { editor } = wired();

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[15]));

  const [label, ...more] = editor.view.labels.main?.labels ?? [];

  expect(more).toEqual([]);
  expect(label).toMatchObject({
    id: 15,
    says: { kind: "module", wired: { name: "String 1", place: 2, of: 3 } },
  });

  const [x, y] = shownAt(editor, topOf(MIDDLES[15]));

  expect(label?.at[0]).toBeCloseTo(x, -1);
  expect(label?.at[1]).toBeCloseTo(y, -1);
});

test("in Select the label of a module in no string says no string", () => {
  const { editor } = wired();

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[18]));

  const [label] = editor.view.labels.main?.labels ?? [];

  expect(label).toMatchObject({ id: 18, says: { kind: "module" } });
  expect(label?.says.wired).toBeUndefined();
});

test("in Wire the string picked has a label at its first module with its count and cold voltage", () => {
  const { editor } = wired();

  editor.act("level.strings");
  editor.select(21);

  const [label, ...more] = editor.view.labels.main?.labels ?? [];

  expect(more).toEqual([]);
  expect(label).toMatchObject({
    id: 21,
    says: { kind: "string", name: "String 1", values: { kind: "string", modules: [16, 15, 17] } },
  });
  // 3 × 43.96314 V at −10 °C; the label's object is the string's first module.
  const says = label?.says.values;

  expect(says?.kind === "string" ? says.coldVoltage : undefined).toBeCloseTo(131.889_42, 3);
  expect(label?.at[0]).toBeCloseTo(shownAt(editor, topOf(MIDDLES[16]))[0], -1);

  // Let go, it has none.
  editor.select(21);

  expect(editor.view.labels.main?.labels).toEqual([]);
});

const labelled = (editor: ReturnType<typeof wired>["editor"], kind: "module" | "string") =>
  labelNumbers(
    editor.view.labels.main?.labels.at(kind === "module" ? 0 : -1)?.says ?? { kind, name: "" },
  );

test("in Select a wired module's label reads its string and place", () => {
  const { editor } = wired();

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[15]));

  expect(labelled(editor, "module")).toEqual(["String 1", "Nr. 2 von 3"]);
});

test("in Select an unwired module's label reads that it has no string", () => {
  const { editor } = wired();

  editor.act("level.modules");
  clickAt(editor, onSouth(MIDDLES[18]));

  expect(labelled(editor, "module")).toEqual(["Ohne String"]);
});

test("in Select a picked string's label reads its count and cold voltage", () => {
  const { editor } = wired();

  editor.act("level.strings");
  editor.select(21);

  expect(labelled(editor, "string")).toEqual(["3 Module", "Leerlauf 132 V bei −10 °C"]);
});
