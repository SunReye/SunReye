/// <reference types="bun" />
// Move and Rotate (#908, #924): one gizmo, each handle drag one engine transaction, cancelled by
// Esc or a second finger, refused previews kept at the last valid shape, and Esc backing out one
// step at a time. The value box's typing is `values.test.ts`. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { bench, clickAt, key, named, pointer, saved } from "./editor.harness.ts";
import { keptAt } from "./kept.harness.ts";
import { A, B, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";
import { dragArrow, dragRing, fieldsOf, shownHandles } from "./transform.harness.ts";

/** The offsets of the moves `calls` previewed. */
const offsetsOf = (calls: readonly Call[]): (readonly number[])[] =>
  calls.flatMap((call) =>
    call.name === "preview" && call.args[0].op === "move" ? [call.args[0].offset] : [],
  );

test("in Move and Rotate chosen with nothing selected they ask to pick and call no engine", () => {
  const { editor, calls } = bench(twoHouses());

  calls.length = 0;

  for (const [name, mode] of [
    ["m", "move"],
    ["r", "rotate"],
  ] as const) {
    expect(key(editor, name)).toBe(true);
    expect(editor.view.mode).toBe(mode);
    expect(editor.view.asks).toBe("object");
    expect(editor.view.handles).toEqual([]);
  }

  expect(named(calls)).toEqual([]);

  // Picked, the gizmo shows and the question goes.
  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.asks).toBeUndefined();
  expect(editor.view.handles.map(({ handle }) => handle)).toEqual(["ring"]);
});

test("in Move a drag on an arrow is begin, a preview per move and one commit, undone byte-identical", () => {
  const { editor, engine, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");

  const before = saved(engine);

  expect(shownHandles(editor)).toEqual(["x", "z", "free"]);

  calls.length = 0;

  const last = dragArrow(editor, "x", [1, 2.5]);

  pointer(editor, "up", last);

  const [begin, ...moved] = calls.filter(({ name }) => name !== "read");

  expect(begin).toMatchObject({
    name: "begin",
    args: [{ op: "move", ids: [A.part], offset: [0, 0] }],
  });
  expect(named(moved)).toEqual(["preview", "preview", "commit"]);

  // Along x only, as far as the pointer went.
  offsetsOf(moved.slice(0, 2)).forEach(([x, z], at) => {
    expect(x).toBeCloseTo([1, 2.5][at] ?? 0, 9);
    expect(z).toBe(0);
  });
  expect(editor.view.unsaved).toBe(true);
  // The gizmo stands on the house where it went.
  expect(editor.view.handles[0]).toMatchObject({ handle: "arrow" });

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Move Esc or a second finger during a drag cancels it and the scene is as before", () => {
  const { editor, engine, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");

  const before = saved(engine);

  dragArrow(editor, "x", [1]);
  calls.length = 0;
  // Esc backs out one step at a time: first the drag.
  expect(key(editor, "Escape")).toBe(true);
  expect(named(calls).filter((name) => name !== "read")).toEqual(["cancel"]);
  expect(saved(engine)).toBe(before);
  expect(editor.view.mode).toBe("move");
  expect(editor.view.values).toBeUndefined();

  dragArrow(editor, "z", [1], { kind: "touch" });
  pointer(editor, "down", [100, 100], { kind: "touch", id: 2 });

  expect(saved(engine)).toBe(before);
  expect(editor.view.unsaved).toBe(false);

  // Nothing is left of the drag: a release of the first finger does nothing.
  calls.length = 0;
  pointer(editor, "up", [100, 100], { kind: "touch" });

  expect(named(calls).filter((name) => name !== "pick" && name !== "read")).toEqual([]);
});

test("in Move a refused preview keeps the last valid shape and draws the offending house red", () => {
  const { editor, engine, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");

  const before = saved(engine);

  // 1 m east is clear; 5 m east lays A onto B.
  const last = dragArrow(editor, "x", [1, 5]);

  expect(editor.view.refused).toEqual({ code: "touching_building", ids: [B.building] });
  expect(editor.view.red).toEqual(B.meshes);
  // The value box and the gizmo stay at the last valid offset.
  expect(fieldsOf(editor)).toEqual([["distance", 1]]);
  expect(editor.view.offset?.map((value) => Math.round(value * 1e6) / 1e6 + 0)).toEqual([1, 0]);

  calls.length = 0;
  pointer(editor, "up", last);

  // The last valid shape is one step, and the reason stays shown.
  expect(named(calls).filter((name) => name !== "read")).toEqual(["commit"]);
  expect(editor.view.refused?.code).toBe("touching_building");
  expect(editor.view.red).toEqual(B.meshes);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
  expect(editor.view.red).toEqual([]);
});

test("in Move during a drag Save, undo, redo, Delete, a mode and a filter are refused uncalled", () => {
  const { editor, engine, calls, asked } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");
  dragArrow(editor, "x", [1]);
  calls.length = 0;

  for (const [name, held] of [
    ["s", { ctrl: true }],
    ["z", { ctrl: true }],
    ["y", { ctrl: true }],
    ["Delete", {}],
    ["r", {}],
    ["b", {}],
  ] as const)
    // Taken, so the browser does nothing either.
    expect(key(editor, name, held)).toBe(true);

  for (const action of ["save", "undo", "redo", "delete", "rotate", "select"] as const)
    editor.act(action);

  editor.filter("module");
  clickAt(editor, ON_B, { button: 2 });

  expect(named(calls)).toEqual([]);
  expect(asked).toEqual([]);
  expect(editor.view.mode).toBe("move");
  expect(editor.view.filter).toBe("dach");
  expect(editor.view.menu).toBeUndefined();

  key(editor, "Escape");

  // The engine answers again.
  expect(saved(engine)).toBeString();
});

test("in Move and Rotate a group moves and turns as one, each one undo step", () => {
  const { editor, engine } = bench(twoHouses());

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });
  key(editor, "m");

  const before = saved(engine);

  pointer(editor, "up", dragArrow(editor, "z", [3]));

  const moved = saved(engine);

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [20, 40]));

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(moved);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("Esc backs out one step at a time: the drag, the value box, then Move for Select", () => {
  const { editor, engine } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [2]));

  const after = saved(engine);

  expect(fieldsOf(editor)).toEqual([["distance", 2]]);

  dragArrow(editor, "x", [1]);
  key(editor, "Escape");

  // The drag is cancelled; the step before it stands.
  expect(saved(engine)).toBe(after);
  expect(editor.view.values).toBeUndefined();

  pointer(editor, "up", dragArrow(editor, "x", [1]));
  key(editor, "Escape");

  expect(editor.view.values).toBeUndefined();
  expect(editor.view.mode).toBe("move");

  key(editor, "Escape");

  expect(editor.view.mode).toBe("select");
  expect(editor.view.handles).toEqual([]);
  expect(editor.view.selection).toEqual([A.part]);
});

test("in Move and Rotate a handle seen within 15° of end-on, or the ground drag under 15°, hides", () => {
  // House A at the middle of the view: end-on is judged along the camera's own line.
  const { editor } = bench(twoHouses(), { views: keptAt(OPENING) });

  clickAt(editor, ON_A);
  key(editor, "m");
  // A drag off the gizmo orbits: from the south, 14° up.
  pointer(editor, "down", [50, 550]);
  pointer(editor, "move", [125, 515]);
  pointer(editor, "up", [125, 515]);

  expect(((editor.view.camera.azimuth + 180) % 360) - 180).toBeCloseTo(0, 9);
  expect(shownHandles(editor)).toEqual(["x"]);

  key(editor, "r");

  expect(shownHandles(editor)).toEqual([]);
});

test("in Move a turned roof shows an arrow along its eave", () => {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4], turn: 30 });

  const { editor } = bench(saved(engine));

  clickAt(editor, [0, 4, 0]);
  key(editor, "m");

  expect(shownHandles(editor)).toEqual(["x", "z", "eave", "free"]);
});

test("in Move a right click or a filter change elsewhere closes the value box", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [1]));
  clickAt(editor, ON_B, { button: 2 });

  // B is selected now: the values were A's.
  expect(editor.view.selection).toEqual([B.part]);
  expect(editor.view.values).toBeUndefined();

  pointer(editor, "up", dragArrow(editor, "x", [1]));
  editor.filter("module");

  expect(editor.view.values).toBeUndefined();
});

test("in Move a house brought back by undo turns red when a drag runs into it", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_B);
  key(editor, "Delete");
  key(editor, "z", { ctrl: true });
  clickAt(editor, ON_A);
  key(editor, "m");
  dragArrow(editor, "x", [5]);

  expect(editor.view.refused).toEqual({ code: "touching_building", ids: [B.building] });
  expect(editor.view.red).toEqual(B.meshes);
});
