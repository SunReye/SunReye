/// <reference types="bun" />
// Modules once they lie (ADR 31, #958): Move mode moves a module or the selection it is in, in
// its face's plane, and Rotate turns each a quarter about its own centre, each one undo step.
// Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import {
  aimedAt,
  bench,
  CANVAS,
  clickAt,
  documentOf,
  doubleClickAt,
  key,
  named,
  pointer,
  shownAt,
} from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";
import { dragHandle, standing } from "./resize.harness.ts";
import { dragArrow, dragRing, shownHandles } from "./transform.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

/** Module, with module 15 of field 14 tapped at x 5, z 6.5 and picked. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  benched.editor.filter("module");
  clickAt(benched.editor, onSouth([5, 6.5]));

  return benched;
}

interface Place {
  readonly at: readonly number[];
  readonly orientation: string;
}

/** Module `id`'s place to the micrometre and its orientation. */
function placeOf(engine: ReturnType<typeof bench>["engine"], id: number): Place | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "module"
    ? {
        at: value.at.map((at) => Math.round(at * 1e6) / 1e6),
        orientation: value.orientation,
      }
    : undefined;
}

test("in Move a module picked shows the gizmo, and a drag of its x arrow moves it as one step", () => {
  const { editor, engine, calls } = picked();

  expect(editor.view.selection).toEqual([15]);

  key(editor, "m");

  expect(shownHandles(editor)).toEqual(["x", "z", "free"]);

  calls.length = 0;
  pointer(editor, "up", dragArrow(editor, "x", [1, 2]));

  expect(calls.find(({ name }) => name === "begin")?.args).toMatchObject([
    { op: "move", ids: [15] },
  ]);
  expect(placeOf(engine, 15)).toMatchObject({ at: [6.73, 1.95] });

  key(editor, "z", { ctrl: true });

  expect(placeOf(engine, 15)).toMatchObject({ at: [4.73, 1.95] });
});

test("in Move a module dragged off its face is drawn red and kept where it last fitted", () => {
  const { editor, engine } = picked();

  key(editor, "m");
  // A metre east fits; 20 m east is off the face.
  pointer(editor, "up", dragArrow(editor, "x", [1, 20]));

  expect(placeOf(engine, 15)).toMatchObject({ at: [5.73, 1.95] });
  expect(editor.view.red).toContain(15);
});

test("in Move modules picked in the roof view show the gizmo on the canvas, sized as in the orbit", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5])));

  editor.filter("module");
  // The face's double click opens its roof view, orthographic.
  doubleClickAt(editor, onSouth([7, 6.5]));
  clickAt(editor, onSouth([2.5, 6.5]));
  clickAt(editor, onSouth([3.7, 6.5]), { held: { shift: true } });
  key(editor, "m");

  expect(editor.view.camera.orthographic).toBe(true);
  expect(shownHandles(editor)).toEqual(["x", "z", "free"]);

  // Each arrow from its foot to its head: on the canvas, about a sixth of its height long.
  for (const handle of editor.view.handles) {
    if (handle.handle !== "arrow") continue;

    const [from, to] = [shownAt(editor, handle.from), shownAt(editor, handle.to)];

    for (const [x, y] of [from, to]) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(CANVAS.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(CANVAS.height);
    }

    expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(40);
  }
});

test("in Move one module of a row shows the gizmo over it, not over its field", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5])));

  editor.filter("module");
  clickAt(editor, onSouth([2.5, 6.5]));
  key(editor, "m");

  const free = editor.view.handles.find(({ handle }) => handle === "free");

  // Module 15 runs from x 1.43 across 1.134 m: its middle is x 1.997.
  expect(free?.handle === "free" ? Math.round(free.at[0] * 1000) / 1000 : undefined).toBe(1.997);
});

test("in Rotate a module picked turns a quarter about its own centre by a drag of the ring", () => {
  const { editor, engine } = picked();

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [45, 90]));

  expect(placeOf(engine, 15)).toMatchObject({ orientation: "landscape", at: [4.4185, 2.2615] });
});

/** Module with module 15 of field 14 tapped at x 5, z 6.5, nothing picked. */
function laid(): ReturnType<typeof bench> {
  const benched = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  benched.editor.filter("module");

  return benched;
}

const FINGER = { kind: "touch" } as const;

test("in Select a press held 300 ms on a module lifts it, and the drag after moves it as one step", () => {
  const { editor, engine, calls, later } = laid();

  aimedAt(editor, "down", onSouth([5, 6.5]));

  expect(editor.view.holding).toBe(true);

  later(300);

  expect(editor.view.lifted).toEqual([15]);

  calls.length = 0;
  aimedAt(editor, "move", onSouth([6, 6.5]));
  aimedAt(editor, "move", onSouth([7, 6.5]));
  aimedAt(editor, "up", onSouth([7, 6.5]));

  expect(named(calls).filter((name) => ["begin", "preview", "commit"].includes(name))).toEqual([
    "begin",
    "preview",
    "preview",
    "commit",
  ]);
  expect(placeOf(engine, 15)).toMatchObject({ at: [6.73, 1.95] });
  expect(editor.view.lifted).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(placeOf(engine, 15)).toMatchObject({ at: [4.73, 1.95] });
});

test("in Select a press on a module that moves before 300 ms navigates and moves nothing", () => {
  const { editor, engine, calls, later } = laid();
  const camera = editor.view.camera;

  calls.length = 0;
  aimedAt(editor, "down", onSouth([5, 6.5]));
  later(100);
  aimedAt(editor, "move", onSouth([7, 6.5]));
  later(300);
  aimedAt(editor, "move", onSouth([8, 6.5]));
  aimedAt(editor, "up", onSouth([8, 6.5]));

  expect(named(calls)).not.toContain("begin");
  expect(editor.view.camera).not.toEqual(camera);
  expect(placeOf(engine, 15)).toMatchObject({ at: [4.73, 1.95] });
});

test("in Select a finger held on a module lifts it, and lifted without moving opens the menu", () => {
  const { editor, later } = laid();

  aimedAt(editor, "down", onSouth([5, 6.5]), FINGER);
  later(300);

  expect(editor.view.lifted).toEqual([15]);

  // Held past a long press, it stays lifted: the lift, not the long press, has it.
  later(400);

  expect(editor.view.menu).toBeUndefined();

  aimedAt(editor, "up", onSouth([5, 6.5]), FINGER);

  expect(editor.view.selection).toEqual([15]);
  expect(editor.view.menu?.items.map(({ action }) => action)).toContain("move");
});

test("in Select a second finger puts a held module's drag back", () => {
  const { editor, engine, later } = laid();

  aimedAt(editor, "down", onSouth([5, 6.5]), FINGER);
  later(300);
  aimedAt(editor, "move", onSouth([7, 6.5]), FINGER);
  aimedAt(editor, "down", onSouth([2, 6.5]), { ...FINGER, id: 2 });

  expect(placeOf(engine, 15)).toMatchObject({ at: [4.73, 1.95] });
  expect(editor.view.lifted).toBeUndefined();
});

/** The modules of field `field`, by id. */
const modulesOf = (engine: ReturnType<typeof bench>["engine"], field: number): number[] =>
  engine
    .elements()
    .filter((element) => element.field === field)
    .map(({ id }) => id);

test("in Resize a field's sides have handles, and one pulled out fills what it gains as one step", () => {
  // Field 14 holds three modules, 15 to 17, in a row from x 2.
  const { editor, engine } = bench(documentOf(ROOF, TYPED, row([2, 6.5], [4.4, 6.5])));

  editor.filter("module");
  editor.select(14);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["fieldLeft", 14],
    ["fieldRight", 14],
    ["fieldBottom", 14],
    ["fieldTop", 14],
  ]);

  // Its right side 1.2 m east: room for one more, 1.154 m on.
  pointer(editor, "up", dragHandle(editor, "fieldRight", 14, [[1.2, 0, 0]]));

  expect(modulesOf(engine, 14)).toEqual([15, 16, 17, 18]);

  // Its right side 1 m back west: the module it gained is no longer wholly inside.
  pointer(editor, "up", dragHandle(editor, "fieldRight", 14, [[-1, 0, 0]]));

  expect(modulesOf(engine, 14)).toEqual([15, 16, 17]);

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine, 14)).toEqual([15, 16, 17, 18]);
});
