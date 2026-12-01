/// <reference types="bun" />
// A rack field on the ground in the editor (#990, ADR 35 *Racks*): added from the ground's menu in
// Dach, picked and edited there as what stands on the ground, its modules picked and wired in
// Module and Verdrahtung as a roof rack's, no roof view for it. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { faceUnder } from "../../../../../../packages/builder/src/editor/roof.ts";
import { unkeptWords } from "../../../../../../packages/builder/src/editor/words.ts";
import { facesOf } from "../../../../../../packages/builder/src/editor/face-counts.ts";
import { aimedAt, bench, clickAt, key, pointer } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { dragHandle, micro, standing } from "./resize.harness.ts";
import { dragArrow, dragRing, shownHandles } from "./transform.harness.ts";
import { modulesOf } from "./wire.harness.ts";
import { flat, gardened, ON_GARDEN_RACK, RACKED } from "./racks.harness.ts";

const RIGHT = { button: 2 } as const;
const BESIDE = [14, 0, 4] as const;

const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select the ground's menu in Dach adds a rack field at the ground spot, picked, in one undo step", () => {
  const { editor, calls } = bench(flat());

  clickAt(editor, BESIDE, RIGHT);

  expect(menuOf(editor)).toContain("add.groundRackField");

  calls.length = 0;
  editor.act("add.groundRackField", "menu");

  const [added] = applied(calls);

  expect(added).toMatchObject({
    op: "add",
    object: { kind: "rackField" },
    // SAFETY: a matcher is only compared, never read as an array.
    place: { ground: expect.any(Array) as unknown },
  });
  expect(editor.view.selection).toEqual([RACKED.rack]);
  expect(editor.view.inspected).toMatchObject([
    { id: RACKED.rack, kind: "groundRackField", values: { kind: "rackField" } },
  ]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.selection).toEqual([]);
});

test("in Select a click on a ground rack's module picks the rack in Dach, and the module in Module", () => {
  const { editor, engine } = bench(gardened());

  clickAt(editor, ON_GARDEN_RACK);

  expect(editor.view.inspected).toMatchObject([{ id: RACKED.rack, kind: "groundRackField" }]);

  key(editor, "escape");
  editor.filter("module");
  clickAt(editor, ON_GARDEN_RACK);

  expect(editor.view.inspected).toMatchObject([{ id: RACKED.module, kind: "module" }]);
  // A roof rack's modules lie on no roof face a roof view could open on: nor do these.
  expect(faceUnder(engine, RACKED.rack)).toBeUndefined();
  expect(faceUnder(engine, RACKED.module)).toBeUndefined();
});

test("in Select a ground rack's menu moves, turns, sizes, copies and deletes it", () => {
  const { editor } = bench(gardened());

  clickAt(editor, ON_GARDEN_RACK, RIGHT);

  expect(editor.view.menu?.items.slice(0, 7)).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "editShape", why: "wrong_kind" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);
});

test("the modules of a ground rack count under it as the face a roof rack's count under", () => {
  const { engine } = bench(gardened());

  expect(facesOf(engine, engine.elements(), [14, 15])).toEqual([
    { face: RACKED.rack, rack: true, number: 1, modules: 2 },
  ]);
});

test("in Wire the modules of a ground rack are taken in order, counted in no string under it, and auto-strung by its id", () => {
  const { editor, engine, calls } = bench(gardened());

  editor.act("level.strings");
  calls.length = 0;

  expect(editor.view.wiring?.unwired).toHaveLength(8);
  expect(editor.view.wiring?.unwiredFaces).toEqual([
    { face: RACKED.rack, rack: true, number: 1, modules: 8 },
  ]);

  aimedAt(editor, "down", ON_GARDEN_RACK, { button: 2 });
  aimedAt(editor, "up", ON_GARDEN_RACK, { button: 2 });

  expect(editor.view.menu?.items.map(({ action }) => action)).toContain(`wire.auto.${RACKED.rack}`);

  key(editor, "escape");
  editor.act(`wire.auto.${RACKED.rack}`);

  expect(applied(calls)).toEqual([{ op: "autoString", face: RACKED.rack }]);
  expect(modulesOf(engine, 22)).toEqual([14, 15, 16, 17, 21, 20, 19, 18]);
  expect(editor.view.wiring?.unwiredFaces).toEqual([]);
});

test("in Resize a ground rack's width handle makes a column more as one undo step", () => {
  const { editor, engine } = bench(gardened());

  clickAt(editor, ON_GARDEN_RACK);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["rackWidth", RACKED.rack],
    ["rackLength", RACKED.rack],
  ]);

  // Its east side 1.2 m east: 5.8 m holds five columns 1.134 m wide, 2 cm apart.
  pointer(editor, "up", dragHandle(editor, "rackWidth", RACKED.rack, [[1.2, 0, 0]]));

  const reading = engine.read([RACKED.rack]);
  const value = "refused" in reading ? undefined : reading.derived.get(RACKED.rack);

  expect(value?.kind === "rackField" ? value.modules : []).toEqual([
    [14, 15, 16, 17, 22],
    [18, 19, 20, 21, 23],
  ]);

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine, RACKED.rack)).toBeUndefined();
});

test("in Select a ground rack's middle is typed in the inspector, one move", () => {
  const { editor, calls } = bench(gardened());

  clickAt(editor, ON_GARDEN_RACK);

  expect(editor.view.measured).toEqual({ id: RACKED.rack, east: 20, south: 4 });

  calls.length = 0;
  editor.enter({ id: RACKED.rack, field: "east", value: 23 });

  expect(applied(calls)).toEqual([{ op: "move", ids: [RACKED.rack], offset: [3, 0] }]);
});

test("in Move the gizmo drags a ground rack, and in Rotate its ring turns it", () => {
  const { editor, engine } = bench(gardened());

  const read = () => {
    const reading = engine.read([RACKED.rack]);
    const value = "refused" in reading ? undefined : reading.derived.get(RACKED.rack);

    return value?.kind === "rackField" ? value : undefined;
  };

  clickAt(editor, ON_GARDEN_RACK);
  key(editor, "m");

  expect(shownHandles(editor)).toEqual(["x", "z", "free"]);

  pointer(editor, "up", dragArrow(editor, "z", [-1]));

  expect(read()?.centre.map(micro)).toEqual([20, 3]);

  key(editor, "r");

  expect(shownHandles(editor)).toEqual(["ring"]);

  pointer(editor, "up", dragRing(editor, [90]));

  expect(micro(read()?.turn ?? Number.NaN)).toBe(90);
});

test("in Select Save with a building moved onto a ground rack asks the store nothing and names the rack", () => {
  const { editor, asked } = bench(
    gardened({ op: "move", ids: [RACKED.building], offset: [14, 0] }),
  );

  editor.act("save");

  const { unkept, misplaced } = editor.view;

  expect(asked).toHaveLength(0);
  expect(unkept).toEqual({
    problem: "layout.module-place",
    modules: [14, 15, 16, 17, 18, 19, 20, 21],
  });
  expect(misplaced).toEqual([{ face: RACKED.rack, rack: true, number: 1, modules: 8 }]);
  expect(editor.view.selection).toEqual([14, 15, 16, 17, 18, 19, 20, 21]);
  expect(unkept && unkeptWords(unkept, misplaced, String, "de")).toContain("Gestellfeld 1");
});

test("in Select the Surroundings level lists a ground rack field, a row picking it", () => {
  const { editor } = bench(gardened());

  editor.act("level.surroundings");

  expect(editor.view.listed).toEqual([
    {
      id: RACKED.rack,
      kind: "groundRackField",
      name: "rackField",
      number: 1,
      depth: 0,
      pickable: true,
    },
  ]);

  editor.select(RACKED.rack);

  expect(editor.view.inspected).toMatchObject([{ id: RACKED.rack, kind: "groundRackField" }]);
});

test("in Select Duplicate copies a ground rack with its modules and picks the copy", () => {
  const { editor, calls } = bench(gardened());

  clickAt(editor, ON_GARDEN_RACK);
  pointer(editor, "down", [0, 0]);
  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [RACKED.rack] }]);
  expect(editor.view.inspected).toMatchObject([{ kind: "groundRackField" }]);
  expect(editor.view.selection).toHaveLength(1);
  expect(editor.view.selection[0]).toBeGreaterThan(21);
});
