/// <reference types="bun" />
// Equipment objects on the ground in the editor (#981, ADR 34, 35): "+" takes the free ground
// nearest the view only where no wall has room; the ground's menu in the Equipment filter adds
// one where the pointer was, a second menu choosing the device where several have none; Move
// and Rotate carry and turn it as a ground item's. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { dragArrow, dragRing } from "./transform.harness.ts";
import { applied } from "./line.harness.ts";
import { EMPTY, twoHouses } from "./selecting.harness.ts";

const RIGHT = { button: 2 } as const;

/** The plant's devices: two inverters and a meter, which is no inverter. */
const PLANT = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter"] },
  { id: 8, name: "Balkon", kinds: ["inverter"] },
  { id: 9, name: "Zähler", kinds: [] },
] as const;

/** A flat-roofed shed 0.8 m square: no wall has room for an inverter, half a metre off a
 * corner. */
const SHED: Operation = {
  op: "placeRoof",
  roof: "flachdach",
  corner: [-0.4, -0.4],
  width: 0.8,
  depth: 0.8,
  eaveHeight: 2,
  top: 2,
};

test("in Select + stands an inverter on the free ground nearest the view where no wall has room, picked", () => {
  for (const document of [undefined, documentOf(SHED)]) {
    const { editor, calls } = bench(document, { plant: PLANT });

    editor.act("level.equipment");
    calls.length = 0;
    editor.act("add.inverter.7");

    const added = applied(calls).at(-1);

    expect(added).toMatchObject({
      op: "add",
      object: { kind: "equipment", equipment: "inverter", device: 7 },
    });
    expect(added?.op === "add" && "near" in added.place).toBe(true);

    const [id] = editor.view.selection;

    expect(editor.view.inspected).toMatchObject([
      { id, kind: "inverter", values: { kind: "groundEquipment", device: 7 } },
    ]);
  }
});

test("in Select the Equipment filter's ground menu adds an inverter at the ground spot, a second menu choosing the device", () => {
  const { editor, engine, calls } = bench(twoHouses(), { plant: PLANT });
  const before = saved(engine);

  editor.act("level.equipment");
  clickAt(editor, EMPTY, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "add.equipment" });

  editor.act("add.equipment", "menu");

  expect(editor.view.menu?.items).toEqual([
    { action: "add.inverter.7", name: "Deye SUN-10K · Wechselrichter" },
    { action: "add.inverter.8", name: "Balkon · Wechselrichter" },
  ]);

  calls.length = 0;
  editor.act("add.inverter.8", "menu");

  const [added] = applied(calls);
  const ground = added?.op === "add" && "ground" in added.place ? added.place.ground : undefined;

  expect(added).toMatchObject({ op: "add", object: { kind: "equipment", device: 8 } });
  expect(ground?.map((at) => Math.round(at * 1e3) / 1e3)).toEqual([EMPTY[0], EMPTY[2]]);
  expect(editor.view.selection).toEqual([23]);
  expect(editor.view.inspected).toMatchObject([{ id: 23, kind: "inverter" }]);
  expect(editor.view.menu).toBeUndefined();

  // With one device left the menu's add takes it at once.
  clickAt(editor, [EMPTY[0] + 1, 0, EMPTY[2] - 1], RIGHT);
  editor.act("add.equipment", "menu");

  expect(editor.view.inspected).toMatchObject([
    { id: 24, kind: "inverter", values: { kind: "groundEquipment", device: 7 } },
  ]);

  // With none left it says so.
  clickAt(editor, [EMPTY[0] - 1, 0, EMPTY[2] + 1], RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "add.equipment", why: "no_device" });

  key(editor, "escape");
  key(editor, "z", { ctrl: true });
  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before.replace('"nextId":23', '"nextId":25'));
});

test("in Select Dach's ground menu offers a device to stand there, and the one chosen goes to the Equipment level, selected", () => {
  const { editor } = bench(twoHouses(), { plant: PLANT });

  clickAt(editor, EMPTY, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "add.equipment" });

  editor.act("add.equipment", "menu");
  editor.act("add.inverter.7", "menu");

  expect(editor.view).toMatchObject({ level: "equipment", inspected: [{ kind: "inverter" }] });
});

test("in Select the ground's menu offers no device to stand where every device has its object", () => {
  const { editor } = bench(twoHouses(), { plant: [] });

  clickAt(editor, EMPTY, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "add.equipment", why: "no_device" });
});

/** Device 7's inverter standing on the ground with its middle at (5, 5): 1. */
const STOOD: Operation = {
  op: "add",
  object: { kind: "equipment", equipment: "inverter", device: 7 },
  place: { ground: [5, 5] },
};

/** What the engine reads of `id`'s middle and turn. */
function standingOf(engine: ReturnType<typeof bench>["engine"], id: number) {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "groundEquipment"
    ? { middle: value.middle.map((at) => Math.round(at * 1e6) / 1e6), rotation: value.rotation }
    : undefined;
}

test("in Move and Rotate one on the ground is carried and turned as a ground item, each one undo step", () => {
  const { editor, engine } = bench(documentOf(STOOD), { plant: PLANT });
  const before = saved(engine);

  editor.act("level.equipment");
  clickAt(editor, [5, 0.35, 5]);

  expect(editor.view.selection).toEqual([1]);

  clickAt(editor, [5, 0.35, 5], RIGHT);

  expect(editor.view.menu?.items.slice(0, 2)).toEqual([{ action: "move" }, { action: "rotate" }]);
  expect(editor.view.menu?.items).toContainEqual({ action: "delete" });

  key(editor, "escape");
  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [1, 2]));

  expect(standingOf(engine, 1)).toEqual({ middle: [7, 5], rotation: 0 });

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [90]));

  expect(standingOf(engine, 1)).toEqual({ middle: [7, 5], rotation: 90 });

  key(editor, "z", { ctrl: true });
  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Select one refused at the ground spot is not added and the menu says why in its place", () => {
  const { editor, engine } = bench(documentOf(SHED), { plant: [PLANT[0]] });
  const before = saved(engine);

  editor.act("level.equipment");
  // Beside the shed's south wall, 5 cm out: its 20 cm depth reaches 5 cm into it.
  clickAt(editor, [0, 0, 0.45], RIGHT);
  editor.act("add.equipment", "menu");

  expect(editor.view.menu?.items).toContainEqual({
    action: "add.equipment",
    why: "inside_building",
  });
  expect(saved(engine)).toBe(before);
});

test("in Move one dragged into a house is refused there and keeps its last place", () => {
  const { editor, engine } = bench(documentOf(SHED, { ...STOOD, place: { ground: [3, 0] } }), {
    plant: PLANT,
  });

  editor.act("level.equipment");
  clickAt(editor, [3, 0.35, 0]);

  expect(editor.view.selection).toEqual([12]);

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [-1, -3]));

  // A metre west it stood clear; three put it in the shed.
  expect(standingOf(engine, 12)).toEqual({ middle: [2, 0], rotation: 0 });
});

test("in Select the Equipment level lists one on the ground by its role", () => {
  const { editor } = bench(documentOf(STOOD), { plant: PLANT });

  editor.act("level.equipment");

  expect(editor.view.listed).toMatchObject([
    { id: 1, kind: "inverter", fact: { text: "Deye SUN-10K" } },
  ]);
});

test("in Select an inverter a house was moved onto needs a new place: listed flagged, red, and Save goes on", () => {
  const document = documentOf(
    SHED,
    {
      op: "add",
      object: { kind: "equipment", equipment: "inverter", device: 7 },
      place: { ground: [2, 0] },
    },
    { op: "move", ids: [1], offset: [2, 0] },
  );

  const { editor, asked } = bench(document, { plant: PLANT });

  editor.act("level.equipment");

  const flagged = editor.view.listed.filter((row) => row.kind === "inverter");

  expect(flagged).toMatchObject([{ needsNewPlace: true }]);
  expect(editor.view.red).toHaveLength(1);

  key(editor, "s", { ctrl: true });

  expect(asked).toHaveLength(1);
  expect(editor.view.unkept).toBeUndefined();
});

test("in Select the grid object a house was moved onto needs a new place too, red", () => {
  // Moved, so stored where the engine stood it; then the shed is moved over it.
  const stored: Operation = { op: "move", ids: [0], offset: [0, 0] };
  const { engine } = bench(documentOf(SHED, stored));
  const reading = engine.read([0]);
  const grid = "refused" in reading ? undefined : reading.derived.get(0);
  const [x, z] = grid?.kind === "groundEquipment" ? grid.middle : [0, 0];
  const document = documentOf(SHED, stored, { op: "move", ids: [1], offset: [x, z] });
  const { editor } = bench(document, { plant: PLANT });

  editor.act("level.equipment");

  expect(editor.view.red).toEqual([0]);
  expect(editor.view.hidden).toEqual([]);
});
