/// <reference types="bun" />
// Equipment objects in the editor (#977, ADR 34): the host hands the plant's devices with their
// kinds; "+" on the Equipment level hangs an inverter without an object in the first free place
// on a wall, one undo step, picked; the level lists each by its device's name; the Equipment
// filter picks it in Select. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, saved } from "./editor.harness.ts";
import { rowWords, titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { applied } from "./line.harness.ts";
import { bare, GRID_ROW, HOUSE } from "./openings.harness.ts";

/** The plant's devices: two inverters, one a hybrid, and a meter, which is no inverter. */
const PLANT = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter"] },
  { id: 8, name: "Balkon", kinds: ["inverter"] },
  { id: 9, name: "Zähler", kinds: [] },
] as const;

const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** The house with device 7's inverter, 13, on its south wall, which the camera faces: from x = 0
 * to x = 0.5, its middle 1.5 m up, its front 30 cm out of the wall at z = 4. */
const hung = (): string =>
  documentOf(GABLE, {
    op: "add",
    object: { kind: "equipment", equipment: "inverter", device: 7 },
    place: { part: HOUSE.part, edge: HOUSE.south, offset: 5 },
  });

const ON_INVERTER = [0.25, 1.5, 4.3] as const;

const opened = () => bench(bare(), { plant: PLANT });

test("in Select the Equipment level's + offers the inverters without an object", () => {
  const { editor } = opened();

  editor.act("level.equipment");

  expect(editor.view.equipment).toEqual([
    { action: "add.inverter.7", kind: "inverter", device: 7, name: "Deye SUN-10K" },
    { action: "add.inverter.8", kind: "inverter", device: 8, name: "Balkon" },
  ]);
  expect(editor.view.listed).toEqual([GRID_ROW]);
});

test("in Select + hangs the chosen inverter in the first free place on a wall, picked, one undo step", () => {
  const { editor, engine, calls } = opened();

  editor.act("level.equipment");
  calls.length = 0;
  editor.act("add.inverter.7");

  expect(applied(calls)).toEqual([
    {
      op: "add",
      object: { kind: "equipment", equipment: "inverter", device: 7 },
      place: { on: HOUSE.building },
    },
  ]);
  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.inspected).toMatchObject([
    { id: HOUSE.first, kind: "inverter", values: { kind: "equipment", device: 7, edge: 7 } },
  ]);
  expect(editor.view.equipment.map(({ device }) => device)).toEqual([8]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
  expect(editor.view.equipment.map(({ device }) => device)).toEqual([7, 8]);
});

test("in Select the Equipment level lists each object by its role with its device as the fact; a row selects it", () => {
  const { editor } = opened();

  editor.act("level.equipment");
  editor.act("add.inverter.8");
  editor.act("add.inverter.7");
  key(editor, "Escape");

  expect(editor.view.listed).toEqual([
    GRID_ROW,
    {
      id: 13,
      kind: "inverter",
      name: "inverter",
      number: 1,
      depth: 0,
      pickable: true,
      fact: { text: "Balkon" },
    },
    {
      id: 14,
      kind: "inverter",
      name: "inverter",
      number: 2,
      depth: 0,
      pickable: true,
      fact: { text: "Deye SUN-10K" },
    },
  ]);
  expect(editor.view.listed.slice(1).map((row) => rowWords(row))).toEqual([
    "Wechselrichter",
    "Wechselrichter 2",
  ]);

  editor.select(14);

  expect(titlesOf(editor.view).title).toBe("Wechselrichter 2");

  expect(editor.view.selection).toEqual([14]);
});

test("in Select the Equipment filter picks an inverter with a click, and so does Dach, the level following", () => {
  const { editor } = bench(hung(), { plant: PLANT });

  editor.act("level.equipment");
  clickAt(editor, ON_INVERTER);

  expect(editor.view.selection).toEqual([HOUSE.first]);
  expect(editor.view.cameras["main"]?.kind).toBe("3d");

  editor.act("level.buildings");
  clickAt(editor, ON_INVERTER);

  expect(editor.view).toMatchObject({ level: "equipment", selection: [HOUSE.first] });
});

test("in Select a Dach list offers no equipment: its filter does not pick it", () => {
  const { editor } = opened();

  editor.act("level.buildings");

  expect(editor.view.equipment).toEqual([]);
});

/** A hybrid inverter's device, which is an inverter and a battery, a meter and a wallbox. */
const MIXED = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter", "battery"] },
  { id: 9, name: "Zähler", kinds: ["meter"] },
  { id: 11, name: "Wallbox", kinds: ["wallbox"] },
] as const;

test("in Select + offers each device and kind without an object; the list names each by its device", () => {
  const { editor } = bench(bare(), { plant: MIXED });

  editor.act("level.equipment");

  expect(editor.view.equipment.map(({ action }) => action)).toEqual([
    "add.inverter.7",
    "add.battery.7",
    "add.meter.9",
    "add.wallbox.11",
  ]);

  editor.act("add.battery.7");
  editor.act("add.wallbox.11");
  key(editor, "Escape");

  expect(editor.view.equipment.map(({ action }) => action)).toEqual([
    "add.inverter.7",
    "add.meter.9",
  ]);
  expect(editor.view.listed).toMatchObject([
    GRID_ROW,
    {
      id: 13,
      kind: "battery",
      name: "battery",
      number: 1,
      pickable: true,
      fact: { text: "Deye SUN-10K" },
    },
    {
      id: 14,
      kind: "wallbox",
      name: "wallbox",
      number: 1,
      pickable: true,
      fact: { text: "Wallbox" },
    },
  ]);

  editor.select(13);

  expect(editor.view.inspected).toMatchObject([{ id: 13, kind: "battery" }]);
});

test("in Select an inverter's page names its wall and its place along it, none for any other object", () => {
  const { editor } = bench(hung(), { plant: PLANT });

  expect(editor.view.stand).toBeUndefined();

  editor.act("level.equipment");
  clickAt(editor, ON_INVERTER);

  expect(editor.view.stand).toEqual({
    wall: { edge: HOUSE.south, direction: "south", length: 10 },
    offset: 5,
  });

  editor.select(GRID_ROW.id);

  expect(editor.view.stand).toBeUndefined();
});
