/// <reference types="bun" />
// A building's Traufhöhe on its page (review of #1031, ADR 35 *The roof chooser*): a building of
// one eave height shows it under the chooser, typed where a ready roof made it, as its Dachneigung
// is: Resize's eave height of its first part, which lifts the whole recipe.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor changes in place. */
import { expect, test } from "bun:test";
import { groupsOf } from "../../../../../../packages/builder/src/editor/fields.ts";
import { bench, documentOf } from "./editor.harness.ts";
import { GABLED, gabled, L_HOUSE, lHouse, twoDormers } from "./shapes.harness.ts";

/** The size rows the selection's page shows. */
function sizeRows(editor: ReturnType<typeof bench>["editor"]) {
  const [one] = editor.view.inspected;
  const [size] = one === undefined ? [] : groupsOf(one, editor.view.measured);

  return size?.rows ?? [];
}

/** `stored` with its building 1 selected where buildings are what a click picks, as in Plan: the
 * building, not its part, though it has one. */
function building(stored: string) {
  const made = bench(stored, {
    unlevelled: true,
    filters: [{ name: "dach", pickable: ["building"], modes: ["select"] }],
  });

  made.editor.select(1);

  return made;
}

test("a building's page shows its Traufhöhe, typed: the building rises by it", () => {
  const { editor } = building(gabled());

  expect(editor.view.inspected[0]?.kind).toBe("building");
  expect(sizeRows(editor).find(({ label }) => label === "Traufhöhe")).toMatchObject({
    value: 3,
    field: "eaves",
  });

  editor.enter({ id: GABLED.building, field: "eaves", value: 4 });

  expect(editor.view.refused).toBeUndefined();
  expect(sizeRows(editor).find(({ label }) => label === "Traufhöhe")?.value).toBeCloseTo(4, 9);
});

test("a ready roof of several parts rises whole when its Traufhöhe is typed", () => {
  const { editor } = building(
    documentOf({
      op: "placeRoof",
      roof: "sheddach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 5,
    }),
  );

  editor.enter({ id: 1, field: "eaves", value: 3.5 });

  expect(editor.view.refused).toBeUndefined();
  expect(sizeRows(editor).find(({ label }) => label === "Traufhöhe")?.value).toBeCloseTo(3.5, 9);
});

test("a building whose parts stand at different eave heights shows no Traufhöhe", () => {
  const { editor } = building(lHouse());

  expect(editor.view.inspected[0]?.id).toBe(L_HOUSE.building);
  expect(sizeRows(editor).map(({ label }) => label)).not.toContain("Traufhöhe");
});

test("a house with dormers shows the Traufhöhe of what stands on the ground, not typed", () => {
  const { editor } = building(twoDormers());

  const eaves = sizeRows(editor).find(({ label }) => label === "Traufhöhe");

  expect(eaves?.value).toBeCloseTo(3, 9);
  expect(eaves?.field).toBeUndefined();
});
