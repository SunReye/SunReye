/// <reference types="bun" />
// Moving and sizing a balcony by its handles (#947, ADR 35 *Balconies*): in Move one handle on its
// floor slides it along its wall and up and down; in Resize one sizes its width, one its depth and
// one its railing. The engine keeps it on its wall, and each drag is one undo step. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { balconied, ON_SLAB } from "./balconies.harness.ts";
import { HOUSE, movesOf } from "./openings.harness.ts";
import { dragHandle, handleOn, micro, sizesOf, standing } from "./resize.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

/** The offset, width, floor, depth and railing the engine reads of balcony `id`, to the
 * micrometre. */
function readOf(engine: ReturnType<typeof bench>["engine"], id: number): number[] {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "balcony"
    ? [value.offset, value.width, value.floor, value.depth, value.railing].map((size) =>
        micro(size),
      )
    : [];
}

test("in Move a balcony's handle on its floor slides it along its wall and down it, one undo step", () => {
  const { editor, engine, calls } = bench(balconied());
  const before = saved(engine);

  clickAt(editor, ON_SLAB);
  key(editor, "m");

  expect(standing(editor)).toEqual([["slide", HOUSE.first]]);
  // In the middle of its floor.
  expect(handleOn(editor, "slide", HOUSE.first).at.map((at) => micro(at))).toEqual([
    -1.5, 2.8, 4.6,
  ]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "slide", HOUSE.first, [[1, -0.3, 0]]));

  expect(movesOf(calls)).toEqual([
    [0, 0, 0],
    [1, 0, -0.3],
  ]);
  expect(readOf(engine, HOUSE.first)).toEqual([3, 3, 2.5, 1.2, 1]);
  expect(fieldsOf(editor)).toEqual([
    ["distance", 1],
    ["rise", -0.3],
  ]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move a balcony dragged above the eave keeps its floor under it", () => {
  const { editor, engine } = bench(balconied());

  clickAt(editor, ON_SLAB);
  key(editor, "m");
  pointer(editor, "up", dragHandle(editor, "slide", HOUSE.first, [[0, 1, 0]]));

  expect(readOf(engine, HOUSE.first)).toEqual([2, 3, 3, 1.2, 1]);
});

test("in Resize a balcony's handles size its width, its depth and its railing, each drag one undo step", () => {
  const { editor, engine, calls } = bench(balconied());

  clickAt(editor, ON_SLAB);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["width", HOUSE.first],
    ["depth", HOUSE.first],
    ["railing", HOUSE.first],
  ]);
  // Its far end, its front and its railing's top, each in the middle.
  expect(
    ["width", "depth", "railing"].map((name) =>
      editor.view.handles
        .flatMap((handle) => (handle.handle === name && "at" in handle ? [handle.at] : []))
        .flat()
        .map((at) => micro(at)),
    ),
  ).toEqual([
    [0, 2.8, 4.6],
    [-1.5, 2.8, 5.2],
    [-1.5, 3.8, 5.2],
  ]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "width", HOUSE.first, [[0.5, 0, 0]]));

  expect(sizesOf(calls)).toEqual([3, 3.5]);
  expect(fieldsOf(editor)).toEqual([["width", 3.5]]);

  pointer(editor, "up", dragHandle(editor, "depth", HOUSE.first, [[0, 0, 0.3]]));

  expect(fieldsOf(editor)).toEqual([["depth", 1.5]]);

  pointer(editor, "up", dragHandle(editor, "railing", HOUSE.first, [[0, 0.2, 0]]));

  expect(fieldsOf(editor)).toEqual([["railing", 1.2]]);
  expect(readOf(engine, HOUSE.first)).toEqual([2, 3.5, 2.8, 1.5, 1.2]);

  key(editor, "z", { ctrl: true });

  expect(readOf(engine, HOUSE.first)).toEqual([2, 3.5, 2.8, 1.5, 1]);
});

test("in Rotate a balcony has no handle", () => {
  const { editor } = bench(balconied());

  clickAt(editor, ON_SLAB);
  key(editor, "r");

  expect(editor.view.handles).toEqual([]);
});
