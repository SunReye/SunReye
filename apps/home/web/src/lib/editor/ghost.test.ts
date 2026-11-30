/// <reference types="bun" />
// Lay row's ghost (ADR 31 *The ghost*, #966): a mouse over the selected face with no button down
// shows where a tap would lay its module, red where it would not fit, from the read `landing`:
// no drag opens, so Save stays free. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, bench, clickAt, documentOf, key, named, type Bench } from "./editor.harness.ts";
import { ROOF, row, SOUTH, TYPED } from "./modules.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

/** Module with Lay row chosen on the south face, a module laid at x 5, z 6.5. */
function laying(): ReturnType<typeof bench> {
  const benched = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  benched.editor.filter("module");
  clickAt(benched.editor, onSouth([8, 6.5]));
  key(benched.editor, "p");

  return benched;
}

/** What the last `landing` read was asked: its face, and its place to the micrometre. */
function askedOf(calls: Bench["calls"]) {
  const call = calls.findLast(({ name }) => name === "landing");
  const [asked] = call?.name === "landing" ? call.args : [];

  return { face: asked?.face, at: asked?.at.map((at) => Math.round(at * 1e6) / 1e6) };
}

/** The corner of the module laid last. */
function lastCorner(engine: Bench["engine"]): readonly number[] | undefined {
  const id = engine.elements().findLast(({ kind }) => kind === "module")?.id;
  const reading = engine.read(id === undefined ? [] : [id]);
  const placed = "refused" in reading || id === undefined ? undefined : reading.derived.get(id);

  return placed?.kind === "module" ? placed.corner : undefined;
}

test("in Lay row a mouse over the selected face shows the ghost where a tap would lay, and no drag opens", () => {
  const { editor, calls } = laying();

  expect(editor.view.ghost).toBeUndefined();

  calls.length = 0;
  aimedAt(editor, "move", onSouth([2, 6.5]));

  expect(named(calls)).not.toContain("begin");
  expect(askedOf(calls)).toEqual({ face: SOUTH, at: [2, 6.5] });
  expect(editor.view.ghost).toMatchObject({ across: [1.134, 0, 0] });
  expect(editor.view.ghost).not.toHaveProperty("refused");
});

test("in Lay row Save is free while the ghost shows, and a tap lays the module it showed", () => {
  const { editor, engine, calls } = laying();

  aimedAt(editor, "move", onSouth([2, 6.5]));

  const shown = editor.view.ghost?.corner;

  editor.act("save");

  expect(named(calls)).toContain("save");
  expect(editor.view.refused).toBeUndefined();

  clickAt(editor, onSouth([2, 6.5]));

  expect(lastCorner(engine)).toEqual(shown);
  expect(editor.view.ghost).toBeUndefined();
});

test("in Lay row the ghost over a module is red, naming it, and goes when the pointer leaves", () => {
  const { editor } = laying();

  aimedAt(editor, "move", onSouth([5.5, 6.5]));

  expect(editor.view.ghost?.refused).toEqual({ code: "overlapping_module", ids: [15] });

  aimedAt(editor, "cancel", onSouth([5.5, 6.5]));

  expect(editor.view.ghost).toBeUndefined();
});

test("in Lay row a finger shows no ghost, nor a mouse off the selected face", () => {
  const { editor } = laying();

  aimedAt(editor, "move", onSouth([2, 6.5]), { kind: "touch" });

  expect(editor.view.ghost).toBeUndefined();

  // The ground in front of the eave.
  aimedAt(editor, "move", [5, 0, 11]);

  expect(editor.view.ghost).toBeUndefined();
});

test("in Lay row a step takes the ghost away", () => {
  const { editor } = laying();

  aimedAt(editor, "move", onSouth([2, 6.5]));
  key(editor, "z", { ctrl: true });

  expect(editor.view.ghost).toBeUndefined();
});

test("in Lay row the ghost over a chimney on the selected face is red, naming it", () => {
  const { editor, engine } = laying();

  engine.apply({
    op: "add",
    object: { kind: "roofChimney" },
    place: { part: 2, face: SOUTH, centre: [2, 6.5] },
  });
  aimedAt(editor, "move", onSouth([2, 6.5]));

  expect(editor.view.ghost?.refused?.code).toBe("overlapping_roof_item");
});

test("in Lay row a press refused shows no ghost until it is let go", () => {
  const { editor } = laying();

  // By the eave: the row's first module would reach off the face.
  aimedAt(editor, "down", onSouth([2, 7.9]));

  expect(editor.view.refused?.code).toBe("off_face");

  aimedAt(editor, "move", onSouth([2, 6.5]));

  expect(editor.view.ghost).toBeUndefined();

  aimedAt(editor, "up", onSouth([2, 6.5]));
  aimedAt(editor, "move", onSouth([2.1, 6.5]));

  expect(editor.view.ghost).toBeDefined();
});
