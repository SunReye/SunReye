/// <reference types="bun" />
// A rack field's recipe and life in the editor (#988, ADR 35 *Racks*): its menu moves, turns,
// sizes and deletes it, Move and Rotate take it as a roof item, its tilt and spacing are typed,
// and the Modules level lists it beside the module fields. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { groupsOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { ON_RACK, RACKED, racked } from "./racks.harness.ts";
import { micro } from "./resize.harness.ts";
import { dragArrow, dragRing } from "./transform.harness.ts";

const RIGHT = { button: 2 } as const;

/** The rack field picked from the Modules level in Module. */
function picked(document = racked()): ReturnType<typeof bench> {
  const benched = bench(document);

  benched.editor.filter("module");
  benched.editor.act("level.modules");
  benched.editor.select(RACKED.rack);

  return benched;
}

/** The rack field's centre and turn, to the micrometre, and its modules by row and column. */
function readOf(engine: ReturnType<typeof bench>["engine"]) {
  const reading = engine.read([RACKED.rack]);
  const value = "refused" in reading ? undefined : reading.derived.get(RACKED.rack);

  return value?.kind === "rackField"
    ? { at: [...value.centre, value.turn].map((at) => micro(at)), modules: value.modules }
    : undefined;
}

test("in Select a picked rack field's menu on one of its modules moves, turns, sizes and deletes it", () => {
  const { editor } = picked();

  expect(editor.view.unavailable).toEqual({});

  clickAt(editor, ON_RACK, RIGHT);

  expect(editor.view.selection).toEqual([RACKED.rack]);
  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "duplicate", why: "wrong_kind" },
    { action: "delete" },
    { action: "properties" },
  ]);
});

test("in Move a rack field's arrow carries it on its face, its modules kept, as one undo step", () => {
  const { editor, engine } = picked();
  const before = saved(engine);

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [0.5]));

  expect(readOf(engine)).toEqual({
    at: [5.5, 4, 0],
    modules: [
      [14, 15, 16, 17],
      [18, 19, 20, 21],
    ],
  });

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Rotate the ring turns a rack field about its centre, and its azimuth with it", () => {
  const { editor, engine } = picked();

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [30]));

  expect(readOf(engine)?.at).toEqual([5, 4, 30]);
});

test("in Select a rack field's tilt and spacing are typed, each its modules made again", () => {
  const { editor, engine } = picked();
  const [one] = editor.view.inspected;
  const rows = one === undefined ? [] : groupsOf(one).flatMap((group) => group.rows);

  expect(rows.map(({ field, value }) => [field, value])).toEqual([
    ["rackWidth", 4.6],
    ["rackLength", 4.31],
    ["tilt", 15],
    ["spacing", 2.61],
  ]);

  // Rows 3.5 m apart: 4.31 m holds one.
  editor.enter({ id: RACKED.rack, field: "spacing", value: 3.5 });

  expect(readOf(engine)?.modules).toEqual([[14, 15, 16, 17]]);

  editor.enter({ id: RACKED.rack, field: "tilt", value: 10 });

  expect(readOf(engine)?.modules).toEqual([[14, 15, 16, 17]]);
  expect(editor.view.inspected[0]?.values).toMatchObject({ tilt: 10, spacing: 3.5 });
});

test("in Select the Modules level lists a rack field beside the module fields", () => {
  const { editor } = bench(
    racked({
      op: "layRow",
      face: RACKED.face,
      start: [9, 1],
      end: [9, 1],
      orientation: "portrait",
    }),
  );

  editor.act("level.modules");

  expect(editor.view.listed.map(({ kind }) => kind)).toEqual([
    "building",
    "face",
    "rackField",
    "moduleField",
    "moduleType",
  ]);
});

test("in Select Save with a rack field its face no longer holds asks the store nothing and names it", () => {
  // A 3 m setback reaches past its front.
  const { editor, asked } = bench(
    racked({ op: "set", ids: [RACKED.face], property: "setback", value: 3 }),
  );

  editor.act("save");

  expect(asked).toHaveLength(0);
  expect(editor.view).toMatchObject({
    saving: false,
    unkept: { problem: "layout.module-place", modules: [RACKED.rack] },
    misplaced: [{ face: RACKED.face, number: 1, modules: 8 }],
    selection: [RACKED.rack],
  });
});
