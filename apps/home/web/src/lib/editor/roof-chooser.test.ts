/// <reference types="bun" />
// The roof chooser's editor side (ADR 35 *The roof chooser*, #1035): a selected building says what
// roof its generator makes and whether the ridge is turned, a roof chosen or the ridge turned is
// one reshape, and one that would remove modules waits for a yes. Gebäude zeichnen names the
// building it just drew until the next click. The chooser itself is in `RoofChooser.svelte.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimed, bench, clickOn, documentOf, key } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";
import { applied } from "./ready.harness.ts";

/** The Satteldach of `ROOF`, building 1, selected. */
function house() {
  const made = bench(documentOf(ROOF));

  made.editor.select(1);

  return made;
}

test("a selected building says its roof and whether its ridge is turned", () => {
  const { editor } = house();

  expect(editor.view.inspected[0]?.roofing).toEqual({ roof: "satteldach", turned: false });
});

test("a roof chosen is one reshape of the building, which stays selected and says its new roof", () => {
  const { editor, calls } = house();
  // A building of one part is selected as its part, which a reshape keeps.
  const { selection } = editor.view;

  editor.enter({ roofChange: { building: 1, roof: "walmdach" } });

  expect(applied(calls)).toEqual([{ op: "reshape", building: 1, roof: "walmdach" }]);
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.inspected[0]?.roofing).toEqual({ roof: "walmdach", turned: false });
  expect(editor.view.selection).toEqual(selection);
});

test("the ridge turned is one reshape, and turned again it is back", () => {
  const { editor, calls } = house();

  editor.enter({ roofChange: { building: 1, turnRidge: true } });

  expect(applied(calls)).toEqual([{ op: "reshape", building: 1, turnRidge: true }]);
  expect(editor.view.inspected[0]?.roofing).toEqual({ roof: "satteldach", turned: true });

  editor.enter({ roofChange: { building: 1, turnRidge: true } });

  expect(editor.view.inspected[0]?.roofing).toEqual({ roof: "satteldach", turned: false });
});

test("a building drawn by hand says no roof and takes no reshape", () => {
  const { editor, calls } = bench(
    documentOf({
      op: "drawRectangle",
      corners: [
        [0, 0],
        [4, 3],
      ],
      eaveHeight: 3,
    }),
  );

  editor.select(1);

  expect(editor.view.inspected[0]?.roofing).toEqual({ turned: false });

  editor.enter({ roofChange: { building: 1, roof: "walmdach" } });

  expect(applied(calls)).toEqual([{ op: "reshape", building: 1, roof: "walmdach" }]);
  expect(editor.view.refused?.code).toBe("no_ready_roof");
});

/** The Satteldach with a module on each of its two faces, building 1 selected. */
function lit() {
  const made = bench(
    documentOf(ROOF, TYPED, row([5, 6.5]), {
      op: "layRow",
      face: 12,
      start: [5, 1.5],
      end: [7, 1.5],
      orientation: "portrait",
    }),
  );

  made.editor.select(1);

  return made;
}

test("a reshape that would remove modules waits, names how many, and goes on a yes as one step", () => {
  const { editor, calls, engine } = lit();
  const before = engine.elements().filter(({ kind }) => kind === "module").length;

  editor.enter({ roofChange: { building: 1, roof: "pultdach" } });

  // Nothing was applied: the warning stands first.
  expect(applied(calls)).toEqual([]);
  expect(editor.view.roofAsked).toEqual({
    change: { building: 1, roof: "pultdach" },
    modules: before - 1,
  });
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(before);

  editor.enter({ roofAnswer: "go" });

  expect(applied(calls)).toEqual([{ op: "reshape", building: 1, roof: "pultdach" }]);
  expect(editor.view.roofAsked).toBeUndefined();
  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(1);

  editor.act("undo");

  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(before);
});

test("a reshape that would remove modules and is declined changes nothing", () => {
  const { editor, calls } = lit();

  editor.enter({ roofChange: { building: 1, roof: "pultdach" } });
  editor.enter({ roofAnswer: "stay" });

  expect(applied(calls)).toEqual([]);
  expect(editor.view.roofAsked).toBeUndefined();
  expect(editor.view.unsaved).toBe(false);
});

test("a reshape that removes no module goes at once", () => {
  const { editor, calls } = lit();

  editor.enter({ roofChange: { building: 1, roof: "walmdach" } });

  expect(applied(calls)).toEqual([{ op: "reshape", building: 1, roof: "walmdach" }]);
  expect(editor.view.roofAsked).toBeUndefined();
});

test("any other entry drops a reshape that waits", () => {
  const { editor } = lit();

  editor.enter({ roofChange: { building: 1, roof: "pultdach" } });
  editor.enter({ ids: [1], property: "name", value: "Haus" });

  expect(editor.view.roofAsked).toBeUndefined();
});

test("Gebäude zeichnen names the building it just drew until the next click", () => {
  const { editor } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [10, 0]);

  expect(editor.view.fresh).toBeUndefined();

  aimed(editor, "move", [5, 8]);
  clickOn(editor, [5, 8]);

  const [building] = editor.view.selection;

  expect(building).toBeDefined();
  expect(editor.view.fresh).toBe(building);
  expect(editor.view.inspected[0]?.roofing).toEqual({ roof: "satteldach", turned: false });

  // The next click, on the ground: the first of the next building.
  clickOn(editor, [20, 20]);

  expect(editor.view.fresh).toBeUndefined();
});
