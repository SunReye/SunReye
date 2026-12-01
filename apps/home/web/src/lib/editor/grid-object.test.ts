/// <reference types="bun" />
// The grid object in the editor (#983, ADR 34): always in a scene with a building, the Equipment
// filter picks it and the Equipment level lists it; Move and Rotate carry and turn it, but no
// menu deletes it, and nothing offers a second. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { bare, GABLE } from "./openings.harness.ts";
import { dragArrow, dragRing } from "./transform.harness.ts";

/** The plant's devices: an inverter. */
const PLANT = [{ id: 7, name: "Deye SUN-10K", kinds: ["inverter"] }] as const;

/** The grid object's id: the engine's, always the same. */
const GRID = 0;

/** Where the engine stands the grid object, x and z. */
function middleOf(engine: ReturnType<typeof bench>["engine"]): readonly [number, number] {
  const reading = engine.read([GRID]);
  const value = "refused" in reading ? undefined : reading.derived.get(GRID);

  if (value?.kind !== "groundEquipment") throw new TypeError("no grid object");

  return value.middle;
}

const opened = () => bench(bare(), { plant: PLANT });

/** The house of `bare`, its grid object moved from behind it, north, to before it, south, where
 * the camera sees it. */
function inSight(): ReturnType<typeof bench> {
  const { engine } = opened();
  const [, z] = middleOf(engine);
  const moved: Operation = { op: "move", ids: [GRID], offset: [0, 6 - z] };

  return bench(documentOf(GABLE, moved), { plant: PLANT });
}

test("in Select the Equipment level lists the grid object, and offers none to add", () => {
  const { editor } = opened();

  editor.act("level.equipment");

  expect(editor.view.listed).toMatchObject([{ id: GRID, kind: "grid", name: "grid" }]);
  expect(editor.view.equipment.map(({ action }) => action)).toEqual(["add.inverter.7"]);
});

test("in Select the Equipment filter picks the grid object; its menu moves and turns it, and says it stays", () => {
  const { editor, engine } = inSight();
  const [x, z] = middleOf(engine);

  editor.act("level.equipment");
  clickAt(editor, [x, 0.55, z]);

  expect(editor.view.selection).toEqual([GRID]);
  expect(editor.view.inspected).toMatchObject([
    { id: GRID, kind: "grid", values: { kind: "groundEquipment", equipment: "grid" } },
  ]);

  clickAt(editor, [x, 0.55, z], { button: 2 });

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "delete", why: "grid_stays" },
    { action: "properties" },
  ]);
});

test("in Move the grid object is carried as a ground item in one undo step, and then stored", () => {
  const { editor, engine } = opened();
  const before = saved(engine);
  const [x] = middleOf(engine);

  editor.act("level.equipment");
  editor.select(GRID);
  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [1, 2]));

  expect(middleOf(engine)[0]).toBeCloseTo(x + 2, 6);
  expect(saved(engine)).toContain('"equipment":"grid"');

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});

test("in Rotate the grid object is turned in one undo step, and then stored", () => {
  const { editor, engine } = opened();
  const before = saved(engine);

  editor.act("level.equipment");
  editor.select(GRID);
  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [90]));

  const reading = engine.read([GRID]);
  const value = "refused" in reading ? undefined : reading.derived.get(GRID);

  expect(value).toMatchObject({ kind: "groundEquipment", rotation: 90 });
  expect(saved(engine)).toContain('"equipment":"grid"');

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});
