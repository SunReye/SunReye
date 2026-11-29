/// <reference types="bun" />
// A fence drawn as a chain (#951, ADR 31 *A fence*): in its mode, as Draw line, the second click
// adds the fence through the first two, each click after it one more point, each one undo step;
// Esc ends the chain and the fence stays, picked. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickOn, key, named } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";

const round = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** The places of fence `id`'s points, to the micrometre. */
function placesOf(engine: ReturnType<typeof bench>["engine"], id: number): number[][] {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "fence" ? value.fence.points.map(({ x, z }) => [round(x), round(z)]) : [];
}

test("in Fence each click after the first draws the fence on, one undo step each, and Esc ends it picked", () => {
  const { editor, engine, calls } = bench();

  editor.act("fence");

  expect(editor.view.mode).toBe("fence");

  clickOn(editor, [0, 0]);

  expect(named(calls)).not.toContain("apply");

  clickOn(editor, [4, 0]);
  clickOn(editor, [4, 3]);

  expect(applied(calls).map(({ op }) => op)).toEqual(["add", "extendFence"]);
  expect(placesOf(engine, 1)).toEqual([
    [0, 0],
    [4, 0],
    [4, 3],
  ]);

  key(editor, "escape");

  expect(editor.view.selection).toEqual([1]);

  key(editor, "z", { ctrl: true });

  expect(placesOf(engine, 1)).toHaveLength(2);
});

test("in Fence a click on the chain's last point ends it, and the next click starts another", () => {
  const { editor, calls } = bench();

  editor.act("fence");
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);
  clickOn(editor, [4, 0]);
  calls.length = 0;
  clickOn(editor, [10, 10]);

  expect(named(calls)).not.toContain("apply");

  clickOn(editor, [12, 10]);

  expect(applied(calls)).toMatchObject([{ op: "add", object: { kind: "fence" } }]);
});

test("in Fence an undo amid the chain ends it: the next click starts another", () => {
  const { editor, engine, calls } = bench();

  editor.act("fence");
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);
  clickOn(editor, [4, 3]);
  key(editor, "z", { ctrl: true });
  calls.length = 0;
  clickOn(editor, [8, 0]);

  expect(named(calls)).not.toContain("apply");
  expect(placesOf(engine, 1)).toEqual([
    [0, 0],
    [4, 0],
  ]);
});
