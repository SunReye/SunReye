/// <reference types="bun" />
// Roof chimneys in the editor (#948, ADR 35 *Roof chimneys*, ADR 31 *A face spot*): picked in
// Module, added at the face spot from a face's menu and nearest a selected face's middle from the
// add list, copied, and sized by their own handles. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, doubleClickAt, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { AT_EAVE, chimneyed, ON_FACE, ON_TOP, ROOF, roofed } from "./chimneys.harness.ts";

const RIGHT = { button: 2 } as const;

/** A value to the millimetre. */
const milli = (value: number): number => Math.round(value * 1e3) / 1e3;

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a click on a chimney in Module picks it, and from Buildings too, the level following", () => {
  const { editor } = bench(chimneyed());

  editor.filter("module");
  clickAt(editor, ON_TOP);

  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(editor.view.inspected).toMatchObject([
    { id: ROOF.first, kind: "roofItem", values: { kind: "roofChimney", width: 0.6 } },
  ]);
  expect(editor.view.outline.selected).toEqual([ROOF.first]);

  editor.act("level.buildings");
  clickAt(editor, ON_TOP);

  expect(editor.view).toMatchObject({ level: "modules", selection: [ROOF.first] });
});

test("in Select a chimney's menu moves, turns, sizes, copies and deletes it", () => {
  const { editor, engine } = bench(chimneyed());

  editor.filter("module");
  clickAt(editor, ON_TOP, RIGHT);

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);
  expect(editor.view.faceSpot).toBeUndefined();

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
});

test("in Select a chimney chosen from a face's menu stands with its centre at the face spot, picked, in one undo step", () => {
  const { editor, engine, calls } = bench(roofed());

  editor.filter("module");
  clickAt(editor, ON_FACE, RIGHT);

  expect(editor.view.selection).toEqual([ROOF.south]);
  expect(menuOf(editor).at(-3)).toBe("add.roofChimney");

  calls.length = 0;
  editor.act("add.roofChimney", "menu");

  const [added] = applied(calls);
  const place = added?.op === "add" && "centre" in added.place ? added.place : undefined;

  expect(added).toMatchObject({ op: "add", object: { kind: "roofChimney" } });
  expect(place && [place.part, place.face, ...place.centre.map((at) => milli(at))]).toEqual([
    ROOF.part,
    ROOF.south,
    -2,
    2,
  ]);
  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(editor.view.inspected).toMatchObject([{ kind: "roofItem" }]);
  expect(editor.view.properties).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.faceSpot).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(roofed().replace('"nextId":13', '"nextId":14'));
});

test("in Select a chimney that does not fit at the face spot is not added, and the menu says why", () => {
  const { editor, engine } = bench(roofed());
  const before = saved(engine);

  editor.filter("module");
  clickAt(editor, AT_EAVE, RIGHT);
  editor.act("add.roofChimney", "menu");

  expect(saved(engine)).toBe(before);
  expect(editor.view.menu?.items.at(-3)).toEqual({ action: "add.roofChimney", why: "off_face" });
});

test("in Select the add list adds a chimney nearest the selected face's middle, picked", () => {
  const { editor, calls } = bench(roofed());

  editor.act("level.modules");

  expect(editor.view.roofItems).toBe(false);

  clickAt(editor, ON_FACE);

  expect(editor.view.roofItems).toBe(true);

  calls.length = 0;
  editor.act("add.roofChimney");

  expect(applied(calls)).toEqual([
    { op: "add", object: { kind: "roofChimney" }, place: { on: ROOF.south } },
  ]);
  expect(editor.view.selection).toEqual([ROOF.first]);
  // The chimney itself selected, the next one goes on its face too.
  calls.length = 0;
  editor.act("add.roofChimney");

  expect(applied(calls)).toMatchObject([{ place: { on: ROOF.south } }]);
});

test("in Select the add list offers no chimney in Dach", () => {
  const { editor } = bench(roofed());

  clickAt(editor, ON_FACE);

  expect(editor.view.roofItems).toBe(false);
});

test("in Select Duplicate copies a chimney beside it and picks the copy", () => {
  const { editor, calls } = bench(chimneyed());

  editor.filter("module");
  clickAt(editor, ON_TOP);
  calls.length = 0;
  editor.act("duplicate");

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [ROOF.first] }]);
  expect(editor.view.selection).toEqual([ROOF.first + 1]);
});

test("in Select Ctrl+D on a house with a chimney picks only the house's copy, not its chimney's", () => {
  const { editor } = bench(chimneyed());

  editor.filter("dach");
  clickAt(editor, ON_FACE);

  expect(editor.view.selection).toEqual([ROOF.part]);

  key(editor, "d", { ctrl: true });

  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["building"]);
});

test("in Select a chimney's width, depth and height are typed as Resize sizes it", () => {
  const { editor, calls } = bench(chimneyed());

  editor.filter("module");
  clickAt(editor, ON_TOP);
  calls.length = 0;
  editor.enter({ id: ROOF.first, field: "chimneyDepth", value: 0.8 });

  expect(applied(calls)).toEqual([{ op: "resize", id: ROOF.first, handle: "depth", value: 0.8 }]);
  expect(editor.view.inspected).toMatchObject([{ values: { depth: 0.8 } }]);
});

test("in Select a chimney is picked in its face's roof view, which stays, as does an added one", () => {
  const { editor } = bench(chimneyed());

  editor.filter("module");
  doubleClickAt(editor, ON_FACE);

  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: ROOF.south });

  clickAt(editor, ON_TOP);

  expect(editor.view.selection).toEqual([ROOF.first]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: ROOF.south });

  // One added at the face spot in the roof view is picked, the view staying on its face.
  clickAt(editor, ON_FACE, RIGHT);
  editor.act("add.roofChimney", "menu");

  expect(editor.view.selection).toEqual([ROOF.first + 1]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: ROOF.south });
});
