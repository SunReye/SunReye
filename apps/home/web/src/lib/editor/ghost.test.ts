/// <reference types="bun" />
// Lay row's ghost (ADR 31 *The ghost*, #966): a mouse over the selected face with no button down
// shows where a tap would lay its module, red where it would not fit, from the read `landing`:
// no drag opens, so Save stays free. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, bench, clickAt, documentOf, key, named } from "./editor.harness.ts";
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

test("in Lay row a mouse over the selected face shows the ghost where a tap would lay, and no drag opens", () => {
  const { editor, engine, calls } = laying();

  expect(editor.view.ghost).toBeUndefined();

  calls.length = 0;
  aimedAt(editor, "move", onSouth([2, 6.5]));

  const { ghost } = editor.view;

  expect(named(calls)).not.toContain("begin");

  const call = calls.find(({ name }) => name === "landing");
  const [asked] = call?.name === "landing" ? call.args : [];

  expect(asked?.face).toBe(SOUTH);
  expect(asked?.at.map((at) => Math.round(at * 1e6) / 1e6)).toEqual([2, 6.5]);
  expect(ghost?.refused).toBeUndefined();
  expect(ghost?.across.map((at) => Math.round(at * 1000) / 1000)).toEqual([1.134, 0, 0]);

  // Save is free while it shows.
  editor.act("save");

  expect(named(calls)).toContain("save");
  expect(editor.view.refused).toBeUndefined();

  // A tap there lays the module the ghost showed, and the ghost goes.
  clickAt(editor, onSouth([2, 6.5]));

  const laid = engine.elements().filter(({ kind }) => kind === "module");
  const reading = engine.read([laid.at(-1)?.id ?? 0]);
  const placed = "refused" in reading ? undefined : reading.derived.get(laid.at(-1)?.id ?? 0);

  expect(placed?.kind === "module" ? placed.corner : undefined).toEqual(ghost?.corner);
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
