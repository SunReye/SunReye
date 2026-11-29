/// <reference types="bun" />
// The label layer (#908 *Labels*, #942): a label for each selected object on every canvas, its
// row laid from places held until the object has moved about 16 px on screen. Asserted as view
// state. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, pointer, shownAt } from "./editor.harness.ts";
import { A, B, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";
import { dragArrow } from "./transform.harness.ts";

/** House A's roof in its middle: the label's object end. */
const A_TOP = [0, 3, 0.5] as const;

/** Pans the first canvas `dx` pixels across with the middle button. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the editor under test.
function panned(editor: ReturnType<typeof bench>["editor"], dx: number): void {
  pointer(editor, "down", [400, 300], { button: 1 });
  pointer(editor, "move", [400 + dx, 300], { button: 1 });
  pointer(editor, "up", [400 + dx, 300], { button: 1 });
}

test("in Select a selected part has one label on its canvas, at the top of the part", () => {
  const { editor } = bench(twoHouses());

  expect(editor.view.labels.main?.labels).toEqual([]);

  clickAt(editor, ON_A);

  const [label, ...more] = editor.view.labels.main?.labels ?? [];
  const [x, y] = shownAt(editor, A_TOP);

  expect(more).toEqual([]);
  expect(label).toMatchObject({ id: A.part, says: { kind: "part" } });
  expect(label?.at[0]).toBeCloseTo(x, 0);
  expect(label?.at[1]).toBeCloseTo(y, 0);
  expect(label?.x).toBe(label?.at[0]);
});

test("in Select a label's row stays put while the camera moves its object 16 px or less", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);

  const before = editor.view.labels.main;

  panned(editor, 10);

  const [label] = editor.view.labels.main?.labels ?? [];

  // The leader still ends at the object, which moved about 10 px; the row is laid from where it
  // was.
  expect((label?.at[0] ?? 0) - (before?.labels[0]?.at[0] ?? 0)).toBeGreaterThan(8);
  expect(label?.x).toBe(before?.labels[0]?.x);
  expect(editor.view.labels.main?.around).toEqual(before?.around);
});

test("in Select a label follows once the camera has moved its object past 16 px", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);

  const left = editor.view.labels.main?.around.left ?? 0;

  panned(editor, 10);
  panned(editor, 30);

  const [label] = editor.view.labels.main?.labels ?? [];

  // About 40 px moved: the row is pulled along to 16 px behind its object.
  expect(label?.x).toBeCloseTo((label?.at[0] ?? 0) - 16, 3);
  expect(editor.view.labels.main?.around.left).toBeGreaterThan(left + 10);
});

test("in Select each selected object has its own label, at its own top", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });

  const labels = editor.view.labels.main?.labels ?? [];

  expect(labels.map(({ id }) => id)).toEqual([A.part, B.part]);
  expect(labels[1]?.at[0]).toBeCloseTo(shownAt(editor, [8, 3, 0.5])[0], 0);
});

test("in Select a new selection lays its label from where its object is", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  panned(editor, 10);
  clickAt(editor, ON_B);

  const [label] = editor.view.labels.main?.labels ?? [];

  expect(label?.x).toBe(label?.at[0]);
});

test("in Select every canvas has its labels, through its own camera", () => {
  const { editor } = bench(twoHouses(), { canvases: { main: "3d", plan: "plan" } });

  clickAt(editor, ON_A);

  const [onPlan] = editor.view.labels.plan?.labels ?? [];

  expect(onPlan?.id).toBe(A.part);
  expect(onPlan?.at[0]).toBeCloseTo(shownAt(editor, A_TOP, "plan")[0], 0);
});

test("in Move no label shows while a drag runs, and one moved a little stays where it was", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);

  const [before] = editor.view.labels.main?.labels ?? [];

  editor.act("move");

  const last = dragArrow(editor, "x", [0.1]);

  // The value box speaks while the drag runs.
  expect(editor.view.labels.main?.labels).toEqual([]);

  pointer(editor, "up", last);

  const [after] = editor.view.labels.main?.labels ?? [];

  expect(after?.at[0]).not.toBeCloseTo(before?.at[0] ?? 0, 0);
  expect(after?.x).toBe(before?.x);
});

test("in Move a label follows an object moved past 16 px", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  editor.act("move");
  pointer(editor, "up", dragArrow(editor, "x", [1.5]));

  const [label] = editor.view.labels.main?.labels ?? [];

  expect(label?.x).toBeCloseTo((label?.at[0] ?? 0) - 16, 3);
});
