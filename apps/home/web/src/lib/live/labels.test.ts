/// <reference types="bun" />
import { expect, test } from "bun:test";
import type { SceneObject } from "@sunreye/builder";
import { PLANT, type PvString } from "../api/core.ts";
import { DATASHEET } from "../editor/modules.harness.ts";
import { liveScene, type Live3d } from "./labels.ts";

const string = (id: number, name: string, input: number, modules: number): PvString => ({
  id,
  name,
  datasheet: { ...DATASHEET, pmax: 400 },
  device: 1,
  input,
  modules,
  optimized: 0,
  tilt: 35,
  azimuth: 0,
  loss: 2,
});

const at = (x: number): SceneObject["at"] => [x, 4, 1];

/** Two 400 W modules in string 11, one in string 12, each at its scene id; the layout's ids are the
 * core's. Device 1 publishes no AC power. */
const scene: Live3d = {
  strings: [string(11, "Süd", 1, 2), string(12, "West", 2, 1)],
  sceneStrings: { "21": 11, "22": 12 },
  objects: [
    { id: 21, kind: "string", device: 1, at: at(1.5) },
    { id: 22, kind: "string", device: 1, at: at(8.5) },
  ],
  estimated: { "1": ["pv.string.power[12]"] },
  // Its profile maps no `inverter.power`: the inverter's chip reads its PV power.
  published: { "1": ["pv.string.power[11]", "pv.string.power[12]", "pv.power", "battery.power"] },
  values: {
    "1": {
      "pv.string.power[11]": 600,
      "pv.string.power[12]": 100,
      "pv.power": 700,
      "battery.power": -350,
      "battery.soc": 64,
    },
    [PLANT]: { "grid.power": -1200, "load.power": 450, "battery.power": -350, "battery.soc": 64 },
  },
};

const strings = (input: Live3d) => liveScene(input).chips.filter(({ kind }) => kind === "string");

test("a string's chip hangs where the scene has its string and opens the string's sheet", () => {
  const [south, west] = strings(scene);

  expect(south).toEqual({
    key: "string-11",
    id: "string-11",
    kind: "string",
    name: "Süd",
    watts: 600,
    soc: null,
    estimated: false,
    stale: false,
    leader: at(1.5),
  });
  expect(west).toMatchObject({ id: "string-12", watts: 100, estimated: true, leader: at(8.5) });
});

test("a string the scene lacks has no chip, nor one the layout lacks", () => {
  expect(strings({ ...scene, objects: [] })).toEqual([]);
  expect(strings({ ...scene, strings: [] })).toEqual([]);
});

test("a string without a live value has no chip and no tint, never a model's figure", () => {
  const silent = liveScene({ ...scene, values: { [PLANT]: {} } });

  expect(silent.chips.filter(({ kind }) => kind === "string")).toEqual([]);
  expect(silent.shares).toEqual(
    new Map([
      [21, null],
      [22, null],
    ]),
  );
});

test("a stale string value is marked stale", () => {
  const [south] = strings({ ...scene, stale: { "1": { "pv.string.power[11]": 40 } } });

  expect(south?.stale).toBe(true);
});

test("each string has its share of its own peak, and never more", () => {
  // 600 W of 2 × 400 W; 100 W of 1 × 400 W.
  expect(liveScene(scene).shares).toEqual(
    new Map([
      [21, 0.75],
      [22, 0.25],
    ]),
  );

  const over = liveScene({ ...scene, values: { "1": { "pv.string.power[11]": 1000 } } });

  expect(over.shares.get(21)).toBe(1);
  expect(over.shares.get(22)).toBeNull();
});

const equipment = (input: Live3d) => liveScene(input).chips.filter(({ kind }) => kind !== "string");

test("without objects, grid, house, battery and inverter chips have no leader", () => {
  const beside = { leader: null, name: null, estimated: false, stale: false };

  expect(equipment(scene)).toEqual([
    { ...beside, key: "grid", id: "grid", kind: "grid", watts: -1200, soc: null },
    { ...beside, key: "house", id: "house", kind: "house", watts: 450, soc: null },
    { ...beside, key: "battery", id: "battery", kind: "battery", watts: -350, soc: 64 },
    { ...beside, key: "inverter-1", id: "inverter", kind: "inverter", watts: 700, soc: null },
  ]);
});

test("a stale plant flow is marked stale", () => {
  const [grid, house] = equipment({ ...scene, stale: { [PLANT]: { "grid.power": 40 } } });

  expect([grid?.stale, house?.stale]).toEqual([true, false]);
});

test("an equipment object carries its device's chip on a leader line; the house has none", () => {
  const chips = equipment({
    ...scene,
    objects: [
      ...scene.objects,
      { id: 1, kind: "equipment", equipment: "grid", at: at(0) },
      { id: 2, kind: "equipment", equipment: "inverter", device: 1, at: at(2) },
      { id: 3, kind: "equipment", equipment: "battery", device: 1, at: at(4) },
    ],
  });

  expect(chips.map(({ key, leader }) => [key, leader])).toEqual([
    ["grid", at(0)],
    ["house", null],
    ["battery-1", at(4)],
    ["inverter-1", at(2)],
  ]);
  expect(chips.find(({ kind }) => kind === "battery")).toMatchObject({
    id: "battery",
    watts: -350,
    soc: 64,
  });
});

test("a connected car carries its charge power and its vehicle's SOC on a line to it", () => {
  const values = {
    ...scene.values,
    "7": { "ev.connected": 1, "ev.charge.power": 7360, "ev.vehicle.soc": 63 },
  };

  const { chips } = liveScene({
    ...scene,
    objects: [...scene.objects, { id: 9, kind: "car", device: 7, at: at(14) }],
    values,
  });

  expect(chips.at(-1)).toEqual({
    key: "ev-7",
    id: "ev-7",
    kind: "ev",
    name: null,
    watts: 7360,
    soc: 63,
    estimated: false,
    stale: false,
    leader: at(14),
  });
});

test("a car place whose loadpoint reports no vehicle has no chip", () => {
  const { chips } = liveScene({
    ...scene,
    objects: [...scene.objects, { id: 9, kind: "car", device: 7, at: at(14) }],
    values: { ...scene.values, "7": { "ev.connected": 0 } },
  });

  expect(chips.some(({ kind }) => kind === "ev")).toBe(false);
});

const inverter = (input: Live3d) => equipment(input).find(({ kind }) => kind === "inverter");

test("an inverter's chip reads its AC power where its profile maps it, as its sheet does, and its PV power only where it maps none", () => {
  const values = { ...scene.values, "1": { ...scene.values["1"], "inverter.power": 650 } };
  const mapped = { "1": ["pv.power", "inverter.power"] };

  expect(inverter({ ...scene, values, published: mapped })?.watts).toBe(650);
  // Mapped but not yet read: no chip, never the PV power in its place.
  expect(inverter({ ...scene, published: mapped })).toBeUndefined();
  expect(inverter({ ...scene, published: { "1": ["pv.power"] } })?.watts).toBe(700);
});
