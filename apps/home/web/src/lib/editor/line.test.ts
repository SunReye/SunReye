/// <reference types="bun" />
// Line (ADR 31 *Drawing*, ADR 35 *Tracing*, #926): a chain drawn click by click, each line one
// undo step, snapped to what is there; Alt held draws where the pointer is.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import type { Operation, Reach } from "@sunreye/scene";
import { expect, test } from "bun:test";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import {
  aimed,
  aimedAt,
  bench,
  clickAt,
  clickOn,
  documentOf,
  key,
  named,
  saved,
} from "./editor.harness.ts";
import { GABLED, ON_GABLED, gabled } from "./shapes.harness.ts";

/** The operations the engine was asked to run, in order: reads left out. */
const applied = (calls: readonly Call[]): Operation[] =>
  calls.flatMap((call) => (call.name === "apply" ? [call.args[0]] : []));

/** The calls that edit, with what they were made with. */
const edits = (calls: readonly Call[]): (readonly [Operation])[] =>
  applied(calls).map((operation) => [operation]);

/** The points the `nth` line drawn was drawn through. */
function pointsOf(calls: readonly Call[], nth: number): readonly (readonly [number, number])[] {
  const operation = applied(calls)[nth];

  return operation?.op === "drawLine" ? operation.points : [];
}

/** The last place snap candidates were asked for. */
const lastNearby = (calls: readonly Call[]): Reach | undefined =>
  calls.flatMap((call) => (call.name === "nearby" ? [call.args[0]] : [])).at(-1);

/** A closed triangle drawn, left by no chain: nothing takes it out. */
const TRIANGLE = documentOf({
  op: "drawLine",
  points: [
    [1.234_567, -2.345_678],
    [5, -2.345_678],
    [5, -6],
    [1.234_567, -2.345_678],
  ],
});

test("in Line, chosen with L, each click after the first draws a line from the last", () => {
  const { editor, engine, calls } = bench();

  expect(key(editor, "l")).toBe(true);
  expect(editor.view.mode).toBe("line");

  clickOn(editor, [0, 0]);

  expect(named(calls)).not.toContain("apply");

  clickOn(editor, [4, -3]);
  clickOn(editor, [4, -7]);

  expect(edits(calls)).toEqual([
    [
      {
        op: "drawLine",
        points: [
          [expect.closeTo(0, 9), expect.closeTo(0, 9)],
          [expect.closeTo(4, 9), expect.closeTo(-3, 9)],
        ],
      },
    ],
    [
      {
        op: "drawLine",
        points: [expect.anything(), [expect.closeTo(4, 9), expect.closeTo(-7, 9)]],
      },
    ],
  ]);
  // The second starts exactly where the first ended: the engine joins it there.
  expect(pointsOf(calls, 1)[0]).toEqual(pointsOf(calls, 0)[1]);
  expect(saved(engine)).toContain('"edges":[{"id":3,"from":1,"to":2},{"id":6,"from":2,"to":5}]');
  expect(editor.view).toMatchObject({ mode: "line", unsaved: true });
});

test("in Line a click near a point drawn snaps to its exact place and names the snap", () => {
  const { editor, calls } = bench(TRIANGLE);

  editor.act("line");
  clickOn(editor, [8, 3]);
  aimed(editor, "move", [1.3, -2.3]);

  expect(editor.view.snap?.name).toBe("point");

  clickOn(editor, [1.3, -2.3]);

  expect(edits(calls)).toEqual([
    [
      {
        op: "drawLine",
        points: [
          [expect.closeTo(8, 9), expect.closeTo(3, 9)],
          [1.234_567, -2.345_678],
        ],
      },
    ],
  ]);
});

test("in Line, Alt held draws where the pointer is and names no snap", () => {
  const { editor, calls } = bench(TRIANGLE);

  editor.act("line");
  clickOn(editor, [8, 3]);
  aimed(editor, "move", [1.3, -2.3], { held: { alt: true } });

  expect(editor.view.snap).toBeUndefined();

  clickOn(editor, [1.3, -2.3], { held: { alt: true } });

  expect(edits(calls)).toEqual([
    [
      {
        op: "drawLine",
        points: [
          [expect.closeTo(8, 9), expect.closeTo(3, 9)],
          [expect.closeTo(1.3, 9), expect.closeTo(-2.3, 9)],
        ],
      },
    ],
  ]);
});

/** The kinds of operation run, in order. */
const ops = (calls: readonly Call[]): string[] => applied(calls).map(({ op }) => op);

/** Three clicks: two lines that close no loop. */
function openChain(editor: Editor): void {
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);
  clickOn(editor, [4, -3]);
}

test("in Line, Esc ends an unclosed chain, taking its drawing out as one delete; Ctrl+Z brings it back", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);

  const drawn = saved(engine);

  expect(key(editor, "Escape")).toBe(true);
  expect(ops(calls)).toEqual(["drawLine", "drawLine", "delete"]);
  expect(saved(engine)).toContain('"buildings":[]');
  // The tool is kept; a second Esc leaves it.
  expect(editor.view.mode).toBe("line");

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(drawn);

  key(editor, "Escape");

  expect(editor.view.mode).toBe("select");
});

test("in Line a click on the chain's last point ends it as Esc does", () => {
  const { editor, calls } = bench();

  editor.act("line");
  openChain(editor);
  clickOn(editor, [4.05, -3]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "delete"]);
});

test("in Line a chain that closed a loop ends taking nothing out", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);
  clickOn(editor, [0.05, 0]);
  key(editor, "Escape");

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "drawLine"]);
  expect(saved(engine)).toContain('"edges":[');
});

test("leaving Line takes nothing out; a chain started elsewhere takes out the drawing left open", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);
  key(editor, "b");

  expect(ops(calls)).toEqual(["drawLine", "drawLine"]);

  key(editor, "l");
  clickOn(editor, [20, 20]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "delete"]);
  expect(saved(engine)).toContain('"buildings":[]');
});

test("a chain started on a drawing left open goes on with it and takes it not out", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);
  key(editor, "b");
  key(editor, "l");
  clickOn(editor, [4, -3]);
  clickOn(editor, [0, -3]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "drawLine"]);
  // One drawing of three lines.
  expect(saved(engine).match(/"from"/gu)).toHaveLength(3);
});

/** A place on the gabled house's south face 0.2 m in from its eave, its height there. */
const BY_THE_EAVE = [2, 3 + 0.2 * 0.75, 3.8] as const;

test("in Line a chain started on a face of the part selected is drawn on it, snapping to its eave", () => {
  const { editor, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "l");
  aimedAt(editor, "move", BY_THE_EAVE);

  expect(editor.view.snap?.name).toBe("eave");
  expect(lastNearby(calls)).toMatchObject({
    level: { face: GABLED.faces[0] },
  });

  clickAt(editor, BY_THE_EAVE);
  // Straight up the face from the eave: square to it.
  clickAt(editor, [2.1, 4.5, 2]);

  expect(edits(calls)).toEqual([
    [
      {
        op: "drawLine",
        points: [
          [expect.closeTo(2, 9), 4],
          [expect.closeTo(2, 9), expect.closeTo(2, 2)],
        ],
      },
    ],
  ]);
  const [start, end] = pointsOf(calls, 0);

  expect(end?.[0]).toBe(start?.[0]);
});

test("in Line nothing selected, a chain over a house is drawn on the ground", () => {
  const { editor, calls } = bench(gabled());

  key(editor, "l");
  aimedAt(editor, "move", ON_GABLED);

  expect(lastNearby(calls)).toMatchObject({
    level: "ground",
  });
});

test("in Line the Plan camera draws as the 3D one does, snapping to a ground angle", () => {
  const { editor, calls, later } = bench();

  editor.look("plan");
  later(600);
  key(editor, "l");
  clickOn(editor, [0, 0]);
  // 1° off north.
  clickOn(editor, [0.07, -4]);

  expect(edits(calls)).toEqual([
    [{ op: "drawLine", points: [[expect.closeTo(0, 9), expect.closeTo(0, 9)], expect.anything()] }],
  ]);

  const [start, end] = pointsOf(calls, 0);

  expect(end?.[0]).toBe(start?.[0]);
  expect(end?.[1]).toBeCloseTo(-4, 2);
});
