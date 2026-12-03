/// <reference types="bun" />
// Ready dormers (ADR 35 *Ready shapes*, #928): a ready dormer from a roof face's menu where it was
// clicked, from the add list in the middle of the one sloped face selected; one undo step, what it
// made selected. A ready roof is no longer added (#1035). Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { ReadyDormer } from "@sunreye/scene";
import { bench, clickAt, named, saved } from "./editor.harness.ts";
import { applied, house, ON_SOUTH } from "./ready.harness.ts";
import { ON_A, twoHouses } from "./selecting.harness.ts";

const DORMERS: readonly ReadyDormer[] = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
];

test("in Select a right click on a sloped roof face offers the ready dormers", () => {
  const { editor } = bench(house());

  clickAt(editor, ON_SOUTH, { button: 2 });

  const actions = editor.view.menu?.items.map(({ action }) => action) ?? [];

  expect(actions.filter((action) => action.startsWith("dormer."))).toEqual(
    DORMERS.map((dormer) => `dormer.${dormer}` as const),
  );
});

test("in Select a ready dormer from the menu stands where the face was clicked, selected", () => {
  const { editor, engine, calls } = bench(house());
  const before = saved(engine);

  clickAt(editor, ON_SOUTH, { button: 2 });
  calls.length = 0;
  editor.act("dormer.schleppgaube", "menu");

  const [placed] = applied(calls);

  expect(placed).toMatchObject({
    op: "placeDormer",
    dormer: "schleppgaube",
    width: 2,
    depth: 1.5,
  });
  expect(named(calls).filter((name) => name !== "read" && name !== "elements")).toEqual(["apply"]);
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();

  const [part] = editor.view.selection;
  const reading = engine.read([part ?? NaN]);

  expect("refused" in reading ? undefined : reading.derived.get(part ?? NaN)?.kind).toBe("part");

  editor.act("undo");

  expect(saved(engine).replace(/"nextId":\d+/u, "")).toBe(before.replace(/"nextId":\d+/u, ""));
});

test("in Select a right click on a level roof offers no dormer", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A, { button: 2 });

  expect(editor.view.menu?.items.some(({ action }) => action.startsWith("dormer."))).toBe(false);
});
