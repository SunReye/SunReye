/// <reference types="bun" />
// Moving, turning and sizing a roof chimney by handles (#948, ADR 35 *Roof chimneys*): Move's
// arrows slide it in its face, stopped at its edge; Rotate's ring turns it about its centre; in
// Resize one handle sizes its width, one its depth and one its height. Each drag is one undo
// step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { chimneyed, ON_TOP, ROOF } from "./chimneys.harness.ts";
import { dragHandle, micro, standing } from "./resize.harness.ts";
import { dragArrow, dragRing, fieldsOf } from "./transform.harness.ts";

/** The centre, width, depth, height and turn the engine reads of the chimney, to the micrometre. */
function readOf(engine: ReturnType<typeof bench>["engine"]): number[] {
  const reading = engine.read([ROOF.first]);
  const value = "refused" in reading ? undefined : reading.derived.get(ROOF.first);

  return value?.kind === "roofChimney"
    ? [...value.centre, value.width, value.depth, value.height, value.turn].map((at) => micro(at))
    : [];
}

/** The house in Module with its chimney picked. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(chimneyed());

  benched.editor.filter("module");
  clickAt(benched.editor, ON_TOP);

  return benched;
}

test("in Resize a chimney's handles size its width, depth and height, one undo step each", () => {
  const { editor, engine } = picked();
  const before = saved(engine);

  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["chimneyWidth", ROOF.first],
    ["chimneyDepth", ROOF.first],
    ["chimneyHeight", ROOF.first],
  ]);

  // Its right side 0.4 m east: 1 m wide, its left side kept.
  pointer(editor, "up", dragHandle(editor, "chimneyWidth", ROOF.first, [[0.4, 0, 0]]));

  expect(readOf(engine)).toEqual([0.2, 2, 1, 0.6, 1, 0]);
  expect(fieldsOf(editor)).toEqual([["width", 1]]);

  // Its upper side 0.2 m north, level: 0.8 m deep.
  pointer(editor, "up", dragHandle(editor, "chimneyDepth", ROOF.first, [[0, 0, -0.2]]));

  expect(readOf(engine)).toEqual([0.2, 1.9, 1, 0.8, 1, 0]);

  pointer(editor, "up", dragHandle(editor, "chimneyHeight", ROOF.first, [[0, 0.5, 0]]));

  expect(readOf(engine)).toEqual([0.2, 1.9, 1, 0.8, 1.5, 0]);

  for (const _ of [1, 2, 3]) key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move a chimney's arrow slides it in its face and it stops at the eave", () => {
  const { editor, engine } = picked();

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "z", [5]));

  // The eave is at z = 4.5: its lower side stops there.
  expect(readOf(engine).slice(0, 2)).toEqual([0, 4.2]);
});

test("in Rotate the ring turns a chimney about its centre", () => {
  const { editor, engine } = picked();

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [30]));

  expect(readOf(engine)).toEqual([0, 2, 0.6, 0.6, 1, 30]);
});
