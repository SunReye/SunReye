/// <reference types="bun" />
// Line (ADR 31 *Drawing*, ADR 35 *Tracing*, #926): a chain drawn click by click, each line one
// undo step, snapped to what is there; Alt held draws where the pointer is.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { aimed, bench, clickOn, documentOf, key, named, saved } from "./editor.harness.ts";
import { applied, asked, pointsOf } from "./line.harness.ts";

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

  expect(asked(calls)).toEqual([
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

  expect(asked(calls)).toEqual([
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

  expect(asked(calls)).toEqual([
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

test("in Line, Esc ends an unclosed chain and its drawing stays; a second Esc leaves the tool", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);

  const drawn = saved(engine);

  expect(key(editor, "Escape")).toBe(true);
  expect(ops(calls)).toEqual(["drawLine", "drawLine"]);
  expect(saved(engine)).toBe(drawn);
  expect(editor.view.mode).toBe("line");

  key(editor, "Escape");

  expect(editor.view.mode).toBe("select");
  expect(saved(engine)).toBe(drawn);
});

test("in Line a click on the chain's last point ends it, its drawing staying", () => {
  const { editor, calls } = bench();

  editor.act("line");
  openChain(editor);
  clickOn(editor, [4.05, -3]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine"]);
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

test("leaving Line, and starting a chain elsewhere, take no drawing out", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);
  key(editor, "b");
  key(editor, "l");
  clickOn(editor, [-8, 6]);
  clickOn(editor, [-4, 6]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "drawLine"]);
  // Two drawings, each kept.
  expect(saved(engine).match(/"parts"/gu)).toHaveLength(2);
});

test("a chain started on the last point of a drawing left open continues it", () => {
  const { editor, engine, calls } = bench();

  editor.act("line");
  openChain(editor);
  key(editor, "Escape");
  key(editor, "Escape");
  key(editor, "l");
  clickOn(editor, [4, -3]);
  clickOn(editor, [0, -3]);

  expect(ops(calls)).toEqual(["drawLine", "drawLine", "drawLine"]);
  // One drawing of three lines.
  expect(saved(engine).match(/"from"/gu)).toHaveLength(3);
  expect(saved(engine).match(/"parts"/gu)).toHaveLength(1);
});

test("a drawing left open is a row of the Buildings list, and Delete takes it out as one step", () => {
  const { editor, engine } = bench();

  editor.act("line");
  openChain(editor);
  key(editor, "Escape");
  key(editor, "Escape");

  const [row] = editor.view.listed;

  expect(editor.view.listed).toHaveLength(1);

  editor.select(row!.id);
  key(editor, "Delete");

  expect(saved(engine)).toContain('"buildings":[]');

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toContain('"edges":[');
});
