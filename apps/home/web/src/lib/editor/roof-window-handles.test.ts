/// <reference types="bun" />
// Moving, turning and sizing a roof window by handles (#949, ADR 35 *Roof windows*): Move's arrows
// slide it in its face, stopped at its edge and at what it may not overlap; Rotate's ring turns
// it about its centre; in Resize one handle sizes its width and one its length up the roof. Each
// drag is one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { dragHandle, micro, standing } from "./resize.harness.ts";
import { chimneyed, ROOF } from "./chimneys.harness.ts";
import { ON_PANE, windowed } from "./roof-windows.harness.ts";
import { dragArrow, dragRing, fieldsOf } from "./transform.harness.ts";

/** The centre, width, length and turn the engine reads of the window, to the micrometre. */
function readOf(engine: ReturnType<typeof bench>["engine"]): number[] {
  const reading = engine.read([ROOF.first]);
  const value = "refused" in reading ? undefined : reading.derived.get(ROOF.first);

  return value?.kind === "roofWindow"
    ? [...value.centre, value.width, value.length, value.turn].map((at) => micro(at))
    : [];
}

/** The house in Module with its window picked. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(windowed());

  benched.editor.filter("module");
  clickAt(benched.editor, ON_PANE);

  return benched;
}

test("in Resize a window's handles size its width and its length, one undo step each", () => {
  const { editor, engine } = picked();
  const before = saved(engine);

  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["windowWidth", ROOF.first],
    ["windowLength", ROOF.first],
  ]);

  // Its right side 0.4 m east: 1.18 m wide, its left side kept.
  pointer(editor, "up", dragHandle(editor, "windowWidth", ROOF.first, [[0.4, 0, 0]]));

  expect(readOf(engine)).toEqual([0.2, 2, 1.18, 1.18, 0]);
  expect(fieldsOf(editor)).toEqual([["width", 1.18]]);

  // Its upper edge 0.5 m up the roof, along the slope: 1.68 m long, its lower side kept. The roof
  // rises 0.75 m a metre, so 0.4 m on the plan and 0.3 m up; its middle moves 0.2 m up the plan.
  pointer(editor, "up", dragHandle(editor, "windowLength", ROOF.first, [[0, 0.3, -0.4]]));

  expect(readOf(engine)).toEqual([0.2, 1.8, 1.18, 1.68, 0]);

  for (const _ of [1, 2]) key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move a window's arrow slides it in its face and it stops at the eave", () => {
  const { editor, engine } = picked();

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "z", [5]));

  // The eave is at z = 4.5: its pane's lower side, 0.472 m below its middle, stops there.
  expect(readOf(engine).slice(0, 2)).toEqual([0, micro(4.5 - 0.472)]);
});

test("in Move a window dragged toward a chimney stops at its box", () => {
  // The chimney, element 13, about x 0, z 2 with its box to x 0.3; a window, 14, about x 2.
  const { editor, engine } = bench(
    chimneyed({
      op: "add",
      object: { kind: "roofWindow" },
      place: { part: ROOF.part, face: ROOF.south, centre: [2, 2] },
    }),
  );

  editor.filter("module");
  clickAt(editor, [2.1, 4.425, 2.1]);
  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [-2]));

  const reading = engine.read([ROOF.first + 1]);
  const value = "refused" in reading ? undefined : reading.derived.get(ROOF.first + 1);

  // Taken onto the chimney, its left side, 0.39 m from its middle, stops on the box.
  expect(value?.kind === "roofWindow" ? micro(value.centre[0]) : undefined).toBe(0.69);
});

test("in Rotate the ring turns a window about its centre", () => {
  const { editor, engine } = picked();

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [30]));

  expect(readOf(engine)).toEqual([0, 2, 0.78, 1.18, 30]);
});
