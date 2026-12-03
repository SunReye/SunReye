/// <reference types="bun" />
// Ready dormers from the add list (ADR 31 *Ready dormers*, #928): one sloped roof face selected
// offers the ready dormers in the inspector, placed in its middle. The ground's menu offers no
// ready roof any more: Gebäude zeichnen stands one and the roof chooser changes it (#1035). Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { GROUND_ACTIONS } from "../../../../../../packages/builder/src/editor/ground-adding.ts";
import { bench, clickAt, doubleClickAt, key } from "./editor.harness.ts";
import { applied, house, ON_SOUTH } from "./ready.harness.ts";
import { A, EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a right click on empty ground in Dach clears the selection and offers no ready roof, only the obstacles", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  expect(editor.view.selection).toEqual([A.part]);

  clickAt(editor, EMPTY, { button: 2 });

  expect(editor.view.selection).toEqual([]);
  expect(menuOf(editor)).toEqual([
    "add.equipment",
    ...GROUND_ACTIONS,
    "rectangle",
    "line",
    "fence",
  ]);
});

test("in Select a right click on empty ground in Module offers the same menu as in Dach", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, EMPTY, { button: 2 });

  const offered = menuOf(editor);

  expect(["add.box", "line"].every((action) => offered.includes(action))).toBe(true);
  expect(offered.some((action) => action.startsWith("roof."))).toBe(false);
});

/** The house with its south roof face selected, as Module picks it, back in Dach. */
function southSelected(): ReturnType<typeof bench> {
  const benched = bench(house());

  benched.editor.filter("module");
  clickAt(benched.editor, ON_SOUTH);
  key(benched.editor, "escape");
  benched.editor.filter("dach");

  return benched;
}

test("in Select one sloped roof face selected, the add list offers the ready dormers", () => {
  const { editor } = southSelected();

  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["face"]);
  expect(editor.view.dormers).toBe(true);
});

test("in Select a ready dormer from the add list stands in the middle of the face selected", () => {
  const { editor, engine, calls } = southSelected();
  const [face] = editor.view.selection;

  calls.length = 0;
  editor.act("dormer.satteldachgaube");

  const [placed] = applied(calls);

  expect(placed).toMatchObject({ op: "placeDormer", dormer: "satteldachgaube", face });

  // The face runs from its ridge at z = 0 to its eave 0.5 m past the wall at z = 4, its verges
  // as far past x = ±5 each.
  expect(placed).toMatchObject({ middle: [expect.closeTo(0, 3), expect.closeTo(2.25, 3)] });
  expect(editor.view.refused).toBeUndefined();

  const [part] = editor.view.selection;
  const reading = engine.read([part ?? NaN]);

  expect("refused" in reading ? undefined : reading.derived.get(part ?? NaN)?.kind).toBe("part");
});

test("in Select a part selected, the add list offers no dormer and none is placed", () => {
  const { editor, calls } = bench(house());

  clickAt(editor, ON_SOUTH);
  calls.length = 0;
  editor.act("dormer.walmgaube");

  expect(editor.view.dormers).toBe(false);
  expect(applied(calls)).toEqual([]);
});

test("in Select a level roof face selected, the add list offers no dormer", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.face]);
  expect(editor.view.dormers).toBe(false);
});

test("in Select a ready dormer from the add list in Module stands on the face picked there, which stays selected in its roof view", () => {
  const { editor, calls } = bench(house());

  editor.filter("module");
  doubleClickAt(editor, ON_SOUTH);

  const [face] = editor.view.selection;

  expect(editor.view.dormers).toBe(true);
  expect(editor.view.cameras.main?.kind).toBe("roof");

  calls.length = 0;
  editor.act("dormer.flachdachgaube");

  expect(applied(calls)).toMatchObject([{ op: "placeDormer", dormer: "flachdachgaube", face }]);
  expect(editor.view.refused).toBeUndefined();
  // Module picks no parts: the face it picked stays the selection, and its roof view stays open.
  expect(editor.view.selection).toEqual([face ?? NaN]);
  expect(editor.view.cameras.main?.kind).toBe("roof");
});
