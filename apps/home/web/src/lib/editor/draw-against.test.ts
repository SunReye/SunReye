/// <reference types="bun" />
// Gebäude zeichnen against a house (ADR 31 *Against a building*, #1036): a rectangle drawn with a
// wall on another building's wall asks "Zum Haus hinzufügen?"; yes makes it a part of that
// building, no a building of its own, each one undo step.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, read in place. */
import { expect, test } from "bun:test";
import type { Engine } from "@sunreye/scene";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import { bench, clickOn, key } from "./editor.harness.ts";

/** A house 6 m by 4 m from the origin, then a rectangle drawn on its east wall reaching 3 m east:
 * the question stands. */
function drawnAgainst(): { readonly editor: Editor; readonly engine: Engine } {
  const benched = bench();
  const { editor } = benched;

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [6, 0]);
  clickOn(editor, [3, 4]);
  clickOn(editor, [6, 0]);
  clickOn(editor, [6, 4]);
  clickOn(editor, [9, 2]);

  return benched;
}

/** Each building's parts, by id. */
function buildingsOf(engine: Engine): readonly (readonly number[])[] {
  const elements = engine.elements();

  return elements
    .filter(({ kind }) => kind === "building")
    .map(({ id }) =>
      elements
        .filter((each) => each.kind === "part" && each.building === id)
        .map((each) => each.id),
    );
}

test("a rectangle drawn on another building's wall asks before it stands", () => {
  const { editor, engine } = drawnAgainst();

  expect(editor.view.asking).toBeDefined();
  expect(buildingsOf(engine)).toHaveLength(1);
  // The rectangle stays shown while it asks; the box is gone.
  expect(editor.view.rectangle?.corners).toHaveLength(4);
  expect(editor.view.values).toBeUndefined();
});

test("yes joins the house as a part of it, the new part selected, one undo step", () => {
  const { editor, engine } = drawnAgainst();

  editor.act("join");

  const buildings = buildingsOf(engine);

  expect(buildings).toHaveLength(1);
  expect(buildings[0]).toHaveLength(2);
  expect(editor.view.asking).toBeUndefined();
  // Home's filter picks parts: the part drawn.
  expect(editor.view.selection).toEqual([buildings[0]?.[1] ?? NaN]);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "corner" });

  editor.act("undo");

  expect(buildingsOf(engine)[0]).toHaveLength(1);
});

test("no stands it as a building of its own, selected", () => {
  const { editor, engine } = drawnAgainst();

  editor.act("standAlone");

  expect(buildingsOf(engine)).toHaveLength(2);
  expect(editor.view.asking).toBeUndefined();
  expect(editor.view.selection).toHaveLength(1);
  expect(editor.view.selection).not.toEqual([1]);
});

test("Esc drops the question and keeps the wall; the next click asks again", () => {
  const { editor, engine } = drawnAgainst();

  key(editor, "Escape");

  expect(editor.view.asking).toBeUndefined();
  expect(editor.view.waits).toBe("depth");

  clickOn(editor, [8, 2]);

  expect(editor.view.asking).toBeDefined();
  expect(buildingsOf(engine)).toHaveLength(1);
});
