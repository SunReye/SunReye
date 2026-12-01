/// <reference types="bun" />
// Equipment objects at a wall spot (#979, ADR 35 *A wall spot*): "Hinzufügen" on a wall's menu
// offers an equipment object while the plant has a device to place, a second menu choosing the
// device where several are left; the new one stands at the spot's place along the wall, picked,
// in one undo step, and one past the wall's end is not added. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { PlantDevice } from "../../../../../../packages/builder/src/editor/equipment-adding.ts";
import { bench, clickAt, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { bare, HOUSE, ON_WALL } from "./openings.harness.ts";

const RIGHT = { button: 2 } as const;

/** A hybrid inverter's device, which is an inverter and a battery, and a meter. */
const MIXED: readonly PlantDevice[] = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter", "battery"] },
  { id: 9, name: "Zähler", kinds: ["meter"] },
];

const ONE: readonly PlantDevice[] = [{ id: 9, name: "Zähler", kinds: ["meter"] }];

/** On the south wall 9.9 m along it, 1.5 m up: an object's middle there reaches past its end. */
const AT_THE_END = [4.9, 1.5, 4] as const;

/** A value to the millimetre. */
const milli = (value: number): number => Math.round(value * 1e3) / 1e3;

const menuOf = (editor: ReturnType<typeof bench>["editor"]) => editor.view.menu?.items ?? [];

/** The editor on the bare house with `plant`, in the Equipment filter. */
function equipped(plant: readonly PlantDevice[]) {
  const opened = bench(bare(), { plant });

  opened.editor.act("level.equipment");

  return opened;
}

test("in Select the Equipment filter's right click on a wall picks nothing, keeps the spot and offers only an equipment object", () => {
  const { editor } = equipped(MIXED);

  clickAt(editor, ON_WALL, RIGHT);

  expect(editor.view.selection).toEqual([]);
  expect(editor.view.wallSpot).toMatchObject({ part: HOUSE.part, wall: HOUSE.south });
  expect(menuOf(editor)).toEqual([{ action: "add.equipment" }]);
});

test("in Select a second menu chooses the device; the object stands with its middle at the spot, picked, in one undo step", () => {
  const { editor, engine, calls } = equipped(MIXED);

  clickAt(editor, ON_WALL, RIGHT);
  editor.act("add.equipment", "menu");

  expect(menuOf(editor)).toEqual([
    { action: "add.inverter.7", name: "Deye SUN-10K · Wechselrichter" },
    { action: "add.battery.7", name: "Deye SUN-10K · Batteriespeicher" },
    { action: "add.meter.9", name: "Zähler · Zähler" },
  ]);
  expect(editor.view.wallSpot).toMatchObject({ wall: HOUSE.south });

  calls.length = 0;
  editor.act("add.battery.7", "menu");

  const [added] = applied(calls);

  expect(added).toMatchObject({
    op: "add",
    object: { kind: "equipment", equipment: "battery", device: 7 },
    place: { spot: { part: HOUSE.part, wall: HOUSE.south } },
  });
  expect(editor.view.selection).toEqual([HOUSE.first]);

  // 8 m along the south wall: the battery, 0.6 m wide, begins 0.3 m before.
  const [one] = editor.view.inspected;
  const offset = one?.values?.kind === "equipment" ? one.values.offset : undefined;

  expect(offset === undefined ? undefined : milli(offset)).toBe(7.7);
  expect(editor.view.properties).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.wallSpot).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(bare().replace('"nextId":13', '"nextId":14'));
});

test("in Select with one device left the equipment object is taken at once", () => {
  const { editor, calls } = equipped(ONE);

  clickAt(editor, ON_WALL, RIGHT);
  calls.length = 0;
  editor.act("add.equipment", "menu");

  expect(applied(calls)).toMatchObject([
    { op: "add", object: { kind: "equipment", equipment: "meter", device: 9 } },
  ]);
  expect(editor.view.selection).toEqual([HOUSE.first]);
});

test("in Select one past its wall's end is not added and the menu says why", () => {
  const { editor, engine } = equipped(ONE);
  const before = saved(engine);

  clickAt(editor, AT_THE_END, RIGHT);
  editor.act("add.equipment", "menu");

  expect(saved(engine)).toBe(before);
  expect(menuOf(editor)).toEqual([{ action: "add.equipment", why: "past_wall_end" }]);
  expect(editor.view.wallSpot).toMatchObject({ wall: HOUSE.south });
});

test("in Select with no device left the menu says so and does not open empty; Dach then offers none", () => {
  const { editor } = equipped(ONE);

  editor.act("add.meter.9");
  key(editor, "Escape");
  clickAt(editor, ON_WALL, RIGHT);

  expect(menuOf(editor)).toEqual([{ action: "add.equipment", why: "no_device" }]);

  editor.act("root");
  clickAt(editor, ON_WALL, RIGHT);

  expect(menuOf(editor).map(({ action }) => action)).not.toContain("add.equipment");
});

test("in Select Dach's wall menu offers an equipment object after the openings while a device is left, picked on the Equipment level", () => {
  const { editor, engine } = bench(bare(), { plant: ONE });

  clickAt(editor, ON_WALL, RIGHT);

  expect(menuOf(editor).at(-1)).toEqual({ action: "add.equipment" });

  editor.act("add.equipment", "menu");

  expect(saved(engine)).toContain('"equipment":"meter","device":9');
  expect(editor.view.wallSpot).toBeUndefined();
  // Dach picks no equipment: the Equipment level opens with the new one picked (#979).
  expect([editor.view.level, editor.view.filter]).toEqual(["equipment", "equipment"]);
  expect(editor.view.selection).toEqual([HOUSE.first]);
});

test("in Select an undo or a click elsewhere forgets the spot", () => {
  const { editor } = equipped(MIXED);

  clickAt(editor, ON_WALL, RIGHT);
  editor.act("add.equipment", "menu");
  clickAt(editor, [0, 0, 8]);

  expect(editor.view.wallSpot).toBeUndefined();

  editor.act("add.meter.9");
  clickAt(editor, ON_WALL, RIGHT);
  key(editor, "z", { ctrl: true });

  expect(editor.view.wallSpot).toBeUndefined();
});
