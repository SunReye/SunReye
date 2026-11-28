/// <reference types="bun" />
// The value box and the history (#908, #924): a drag's values beside the pointer, Rotate's angle
// since the drag began, a typed value one undo step whether typed during a drag, after one or
// without one, and undo over the last 200 steps. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf, key, named, pointer, saved } from "./editor.harness.ts";
import { A, ON_A, twoHouses } from "./selecting.harness.ts";
import {
  dragArrow,
  dragFree,
  dragRing,
  fieldsOf,
  reference,
  shownHandles,
} from "./transform.harness.ts";

test("in Rotate a drag on the ring turns clockwise seen from above, the angle since it began", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "r");

  expect(shownHandles(editor)).toEqual(["ring"]);

  calls.length = 0;
  dragRing(editor, [30, 200, 300]);

  const [begin, ...previews] = calls.filter(({ name }) => name !== "read" && name !== "elements");

  // About the middle of the house, on its top: a turn past south keeps counting.
  expect(begin).toMatchObject({
    name: "begin",
    args: [{ op: "rotate", ids: [A.part], centre: [0, 0.5], angle: 0 }],
  });
  expect(
    previews.flatMap((call) =>
      call.name === "preview" && call.args[0].op === "rotate"
        ? [Math.round(call.args[0].angle * 1e6) / 1e6]
        : [],
    ),
  ).toEqual([30, 200, 300]);
  expect(fieldsOf(editor)).toEqual([["angle", 300]]);
});

/** The angles Rotate previewed, to the micrometre. */
const anglesOf = (calls: Parameters<typeof named>[0]): number[] =>
  calls.flatMap((call) =>
    call.name === "preview" && call.args[0].op === "rotate"
      ? [Math.round(call.args[0].angle * 1e6) / 1e6]
      : [],
  );

test("in Rotate the ring snaps within 3° of 90° and names the snap; Alt held turns it free", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "r");
  calls.length = 0;
  const released = dragRing(editor, [30, 88]);

  expect(anglesOf(calls)).toEqual([30, 90]);
  expect(editor.view.snap?.name).toBe("angle");
  expect(fieldsOf(editor)).toEqual([["angle", 90]]);

  pointer(editor, "up", released);
  calls.length = 0;
  dragRing(editor, [88], { held: { alt: true } });

  expect(anglesOf(calls)).toEqual([88]);
  expect(editor.view.snap).toBeUndefined();
});

test("in Rotate the ring snaps to the turn that lays the eave on a ground axis, named the eave", () => {
  // A house turned 10° clockwise: a turn of -10° squares it.
  const { editor, calls } = bench(
    documentOf({
      op: "placeRoof",
      roof: "satteldach",
      corner: [-5, -4],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 6,
      turn: 10,
    }),
  );

  // The gabled house's south face, turned with it.
  clickAt(editor, [-4.072, 4.5, 2.256]);
  key(editor, "r");
  calls.length = 0;
  dragRing(editor, [-12]);

  expect(anglesOf(calls)).toEqual([-10]);
  expect(editor.view.snap?.name).toBe("eave");
});

/** House A's corner at (2, -1). */
const NORTH_EAST = 5;

test("in Rotate a quarter turn on the ring takes the north-east corner south-east", () => {
  const { editor, engine } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [45, 90]));

  const reading = engine.read([NORTH_EAST]);
  const corner = "refused" in reading ? undefined : reading.derived.get(NORTH_EAST);

  // (2, -1) about (0, 0.5), clockwise seen from above: east of the middle and south of it.
  expect(
    corner?.kind === "point" && [corner.x, corner.z].map((v) => Math.round(v * 1e6) / 1e6),
  ).toEqual([1.5, 2.5]);
});

test("in Rotate typing 90 in the value box turns by exactly 90° in one undo step", () => {
  const { editor, engine } = bench(twoHouses());
  const turned = reference({ op: "rotate", ids: [A.part], centre: [0, 0.5], angle: 90 });

  clickAt(editor, ON_A);
  key(editor, "r");

  const before = saved(engine);

  // A press on the ring that never moves is no step: it leaves the value box to type into.
  pointer(editor, "up", dragRing(editor, []));

  expect(fieldsOf(editor)).toEqual([["angle", 0]]);
  expect(saved(engine)).toBe(before);

  editor.type([90]);

  expect(saved(engine)).toBe(turned);
  expect(fieldsOf(editor)).toEqual([["angle", 90]]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Rotate a value typed after a drag takes the drag's place: one undo step for both", () => {
  const { editor, engine } = bench(twoHouses());
  const turned = reference({ op: "rotate", ids: [A.part], centre: [0, 0.5], angle: 90 });

  clickAt(editor, ON_A);
  key(editor, "r");

  const before = saved(engine);

  pointer(editor, "up", dragRing(editor, [20, 33]));
  editor.type([90]);

  expect(saved(engine)).toBe(turned);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move a value typed during a drag ends it there as one undo step", () => {
  const { editor, engine, calls } = bench(twoHouses());
  const moved = reference({ op: "move", ids: [A.part], offset: [3, 0] });

  clickAt(editor, ON_A);
  key(editor, "m");

  const before = saved(engine);
  const last = dragArrow(editor, "x", [1]);

  editor.type([3]);

  expect(saved(engine)).toBe(moved);

  // The release finds no drag.
  calls.length = 0;
  pointer(editor, "up", last);

  expect(named(calls).filter((name) => name !== "read" && name !== "elements")).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move the free drag shows how far and which way, and its fields are typed together", () => {
  const { editor, engine } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");

  const before = saved(engine);

  pointer(editor, "up", dragFree(editor, [[3, 4]]));

  // 5 m, south-east by south: clockwise from north.
  expect(fieldsOf(editor)).toEqual([
    ["distance", 5],
    ["direction", 143.130102],
  ]);

  const after = saved(engine);

  // 5 m due east lays A onto B.
  editor.type([5, 90]);

  expect(editor.view.refused?.code).toBe("touching_building");
  expect(saved(engine)).toBe(after);
  expect(fieldsOf(editor)?.[1]).toEqual(["direction", 143.130102]);

  // Both fields go at once: 2 m due east is clear, though 5 m was not. One step in the drag's place.
  editor.type([2, 90]);

  expect(fieldsOf(editor)).toEqual([
    ["distance", 2],
    ["direction", 90],
  ]);
  expect(saved(engine)).toBe(
    reference({ op: "move", ids: [A.part], offset: [2, -2 * Math.cos(Math.PI / 2)] }),
  );

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("Ctrl+Z undoes the last 200 steps, and no more", () => {
  const { editor, engine } = bench(twoHouses());
  const step = { op: "move", ids: [A.part], offset: [0, -0.01] } as const;

  engine.apply(step);

  const first = saved(engine);

  for (let steps = 0; steps < 200; steps += 1) engine.apply(step);

  for (let undone = 0; undone < 200; undone += 1) key(editor, "z", { ctrl: true });

  expect(editor.view.refused).toBeUndefined();
  expect(saved(engine)).toBe(first);

  key(editor, "z", { ctrl: true });

  expect(editor.view.refused?.code).toBe("nothing_to_undo");
});
