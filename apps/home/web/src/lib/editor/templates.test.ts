/// <reference types="bun" />
// Templates (#908, ADR 35 *Templates*): an empty scene offers the five and empty; one is placed
// centred on the origin, its main eave south, in one undo step, and left selected in Resize.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Template } from "@sunreye/scene";
import { bench, clickOn, key, named, saved } from "./editor.harness.ts";
import { twoHouses } from "./selecting.harness.ts";

/** Each template's wall line, width along x by depth along z (ADR 35). */
const SIZES: readonly (readonly [Template, number, number])[] = [
  ["detachedHouse", 10, 8],
  ["bungalow", 12, 10],
  ["hipRoofHouse", 11, 9],
  ["lHouse", 12, 12],
  ["terraceEnd", 6, 10],
];

test("in Select an empty scene offers templates; a stored scene with a building does not", () => {
  expect(bench().editor.view.templates).toBe(true);
  expect(bench(twoHouses()).editor.view.templates).toBe(false);
});

test.each(SIZES)(
  "in Select %s is placed centred on the origin in one undo step, selected",
  (template, width, depth) => {
    const { editor, engine, calls } = bench();

    editor.act(`template.${template}`);

    const placed = calls.filter(({ name }) => name === "apply");

    expect(placed.map(({ args }) => args)).toEqual([
      [{ op: "placeTemplate", template, corner: [-width / 2, -depth / 2] }],
    ]);

    const [building] = editor.view.selection;

    expect(engine.rectangle([building ?? NaN])).toEqual({
      corner: [-width / 2, -depth / 2],
      width,
      depth,
      turn: 0,
    });
    expect(editor.view).toMatchObject({ templates: false, unsaved: true });

    editor.act("undo");

    // Empty again; the id counter only rises.
    expect(saved(engine)).toContain('"buildings":[]');
  },
);

test("in Select a placed template is left selected in Resize, its handles shown", () => {
  const { editor } = bench();

  editor.act("template.detachedHouse");

  expect(editor.view.mode).toBe("resize");
  expect(editor.view.selection).toHaveLength(1);
  expect(editor.view.handles.length).toBeGreaterThan(0);
});

test("in Select the detached house's eaves run along x: its main eave faces south", () => {
  const { editor, engine } = bench();

  editor.act("template.detachedHouse");

  const reading = engine.read(editor.view.selection);

  if ("refused" in reading) throw new TypeError(reading.refused.code);

  const southern = [...reading.derived.values()].flatMap((value) => {
    if (value.kind !== "face" || value.baseEdge === undefined) return [];

    const edge = reading.derived.get(value.baseEdge);

    if (edge?.kind !== "edge") return [];

    const ends = [edge.from, edge.to].map((id) => reading.derived.get(id));

    return ends.every((end) => end?.kind === "point" && end.z === 4) ? [value.baseEdge] : [];
  });

  expect(southern).toHaveLength(1);
});

test("in Select starting empty calls no engine and takes the offer away", () => {
  const { editor, calls } = bench();

  calls.length = 0;
  editor.act("empty");

  expect(named(calls)).toEqual([]);
  expect(editor.view).toMatchObject({ templates: false, unsaved: false, selection: [] });
});

test("in Gebäude zeichnen a building drawn takes the offer away", () => {
  const { editor } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);
  clickOn(editor, [4, -3]);

  expect(editor.view.templates).toBe(false);
});
