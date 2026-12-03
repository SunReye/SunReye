/// <reference types="bun" />
// Ready shapes from the ground's menu and the add list (ADR 31 *Ready roofs*, *Ready dormers*,
// #928): in Dach a right click on empty ground offers the ready roofs, centred where it struck; one
// sloped roof face selected offers the ready dormers in the inspector, placed in its middle. Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { GROUND_ACTIONS } from "../../../../../../packages/builder/src/editor/ground-adding.ts";
import { worded } from "../../../../../../packages/builder/src/editor/words.ts";
import { bench, clickAt, doubleClickAt, key } from "./editor.harness.ts";
import { applied, house, ON_SOUTH, ROOFS } from "./ready.harness.ts";
import { A, EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a right click on empty ground in Dach clears the selection and offers the ready roofs, then the obstacles", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  expect(editor.view.selection).toEqual([A.part]);

  clickAt(editor, EMPTY, { button: 2 });

  expect(editor.view.selection).toEqual([]);
  expect(menuOf(editor)).toEqual([
    ...ROOFS.map((roof) => `roof.${roof}`),
    "add.equipment",
    ...GROUND_ACTIONS,
    "line",
    "rectangle",
    "roofFromLines",
    "fence",
  ]);
});

test("in Select a ready roof from the ground's menu stands centred where the ground was clicked, selected", () => {
  const { editor, engine, calls } = bench(twoHouses());

  clickAt(editor, EMPTY, { button: 2 });
  calls.length = 0;
  editor.act("roof.pultdach", "menu");

  const [placed] = applied(calls);

  expect(placed).toMatchObject({
    op: "placeRoof",
    roof: "pultdach",
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });
  // Centred on the struck ground point, to float32 meshes' precision.
  expect(placed).toMatchObject({
    corner: [expect.closeTo(EMPTY[0] - 5, 3), expect.closeTo(EMPTY[2] - 4, 3)],
  });
  expect(editor.view.menu).toBeUndefined();

  const [building] = editor.view.selection;

  const rectangle = engine.rectangle([building ?? NaN]);

  if ("refused" in rectangle) throw new TypeError(rectangle.refused.code);

  expect(rectangle.width).toBeCloseTo(10, 9);
  expect(rectangle.depth).toBeCloseTo(8, 9);
});

test("in Select a ready roof from the add list after the ground's menu closed goes in the first free place", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, EMPTY, { button: 2 });
  key(editor, "escape");
  calls.length = 0;
  editor.act("roof.walmdach");

  expect(applied(calls)).toMatchObject([{ op: "placeRoof", corner: [11, -4] }]);
});

test("in Select a ready roof from the add list while the ground's menu is open goes in the first free place", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, EMPTY, { button: 2 });
  calls.length = 0;
  editor.act("roof.walmdach");

  expect(applied(calls)).toMatchObject([{ op: "placeRoof", corner: [11, -4] }]);
  expect(editor.view.menu).toBeUndefined();
});

test("in Select a ready roof from the ground's menu touching a building is refused, and says so", () => {
  const { editor, calls } = bench(twoHouses());

  // House A's south wall stands at z = 2: a roof centred 2 m south of it reaches over it.
  clickAt(editor, [0, 0, 4], { button: 2 });
  calls.length = 0;
  editor.act("roof.satteldach", "menu");

  expect(applied(calls)).toMatchObject([{ op: "placeRoof" }]);
  expect(editor.view.refused?.code).toBe("touching_building");
  expect(worded("touching_building")).not.toBe("touching_building");
  expect(editor.view.selection).toEqual([]);
});

test("in Select a right click on empty ground in Module offers the same menu as in Dach", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, EMPTY, { button: 2 });

  const offered = menuOf(editor);

  expect(["roof.pultdach", "add.box", "line"].every((action) => offered.includes(action))).toBe(
    true,
  );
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
