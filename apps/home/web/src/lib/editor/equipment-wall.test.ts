/// <reference types="bun" />
// An equipment object's life on its wall in the editor (#980, ADR 34): Move slides it along its
// wall by one handle, a drag is one undo step and a cancel leaves the document byte-identical;
// Rotate and Resize are not offered on a wall. One that needs a new place is flagged in the list
// and red on the canvas, and Save is not refused for it; one whose device the host no longer
// hands over is hidden from the canvas, listed as gone, and picks nothing; a host that hands over
// no plant, as the dashboard whose devices could not be read, knows every device (#982). Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { bare, GRID_ROW, HOUSE, movesOf } from "./openings.harness.ts";
import { dragHandle, micro, standing } from "./resize.harness.ts";

const PLANT = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter"] },
  { id: 8, name: "Balkon", kinds: ["inverter"] },
] as const;

const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** Device 7's inverter on the south wall `offset` metres along from x = -5: 13. */
const inverter = (offset: number): Operation => ({
  op: "add",
  object: { kind: "equipment", equipment: "inverter", device: 7 },
  place: { part: HOUSE.part, edge: HOUSE.south, offset },
});

/** Its middle, in front of the wall, for the inverter 5 m along. */
const ON_INVERTER = [0.25, 1.5, 4.3] as const;

const hung = (): string => documentOf(GABLE, inverter(5));

/** The inverter, its wall split 4 m along so that it reaches across the split. */
const split = (): string =>
  documentOf(GABLE, inverter(3.8), { op: "insertPoint", edge: HOUSE.south, offset: 4 });

const offsetOf = (engine: ReturnType<typeof bench>["engine"], id: number): number | undefined => {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "equipment" ? micro(value.offset) : undefined;
};

const selected = () => {
  const opened = bench(hung(), { plant: PLANT });

  opened.editor.act("level.equipment");
  clickAt(opened.editor, ON_INVERTER);

  return opened;
};

test("in Move one handle on an inverter slides it along its wall alone, one undo step", () => {
  const { editor, engine, calls } = selected();
  const before = saved(engine);

  key(editor, "m");

  expect(standing(editor)).toEqual([["slide", 13]]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "slide", 13, [[1.5, 0.4, 0]]));

  // 1.5 m along the wall, and no way up: it hangs by its rule.
  expect(movesOf(calls)).toEqual([
    [0, 0, undefined],
    [1.5, 0, undefined],
  ]);
  expect(offsetOf(engine, 13)).toBe(6.5);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move an inverter dragged past its wall's end stops there; Esc leaves the document as it was", () => {
  const { editor, engine } = selected();
  const before = saved(engine);

  key(editor, "m");
  dragHandle(editor, "slide", 13, [[12, 0, 0]]);

  // The wall is 10 m long: the inverter, 0.5 m wide, stops at 9.5 m.
  expect(editor.view.refused).toBeUndefined();

  key(editor, "Escape");

  expect(saved(engine)).toBe(before);

  pointer(editor, "up", dragHandle(editor, "slide", 13, [[12, 0, 0]]));

  expect(offsetOf(engine, 13)).toBe(9.5);
});

test("in Select an inverter picked offers Move and Delete, and neither Rotate nor Resize", () => {
  const { editor } = selected();

  expect(editor.view.unavailable).toEqual({ rotate: "wrong_kind" });

  clickAt(editor, ON_INVERTER, { button: 2 });

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate", why: "wrong_kind" },
    { action: "delete" },
    { action: "properties" },
  ]);
});

test("in Select an inverter whose wall split under it needs a new place: listed flagged, red, and Save goes on", () => {
  const { editor, asked } = bench(split(), { plant: PLANT });

  editor.act("level.equipment");

  expect(editor.view.listed).toMatchObject([
    GRID_ROW,
    { id: 13, kind: "inverter", needsNewPlace: true },
  ]);
  expect(editor.view.red).toEqual([13]);

  key(editor, "s", { ctrl: true });

  expect(asked).toHaveLength(1);
  expect(editor.view.unkept).toBeUndefined();
});

test("in Select an inverter with a place is listed and drawn plain", () => {
  const { editor } = bench(hung(), { plant: PLANT });

  editor.act("level.equipment");

  expect(editor.view.listed).toEqual([
    GRID_ROW,
    {
      id: 13,
      kind: "inverter",
      name: "inverter",
      number: 1,
      depth: 0,
      pickable: true,
      label: "Deye SUN-10K",
    },
  ]);
  expect(editor.view.red).toEqual([]);
  expect(editor.view.hidden).toEqual([]);
});

test("in Select an inverter whose device is gone is hidden, listed as gone and picks nothing", () => {
  const { editor, engine } = bench(hung(), { plant: [PLANT[1]] });
  const before = saved(engine);

  editor.act("level.equipment");

  expect(editor.view.hidden).toEqual([13]);
  expect(editor.view.listed).toMatchObject([
    GRID_ROW,
    { id: 13, kind: "inverter", deviceGone: true },
  ]);
  expect(editor.view.listed[1]?.label).toBeUndefined();

  clickAt(editor, ON_INVERTER);

  expect(editor.view.selection).toEqual([]);

  // Its row still selects it, and Delete takes it out as one undo step.
  editor.select(13);
  key(editor, "Delete");

  expect(editor.view.listed).toEqual([GRID_ROW]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Select, opened with no plant from its host, every device is known: nothing is hidden", () => {
  const { editor } = bench(hung());

  editor.act("level.equipment");

  expect(editor.view.hidden).toEqual([]);
  expect(editor.view.listed).toMatchObject([GRID_ROW, { id: 13, kind: "inverter" }]);
  expect(editor.view.listed[1]).not.toHaveProperty("deviceGone", true);
});

test("the plant the host hands over is told to the inspector", () => {
  const { editor } = bench(bare(), { plant: PLANT });

  expect(editor.view.plant).toEqual(PLANT);
});
