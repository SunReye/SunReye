/// <reference types="bun" />
// Obstacles in the editor (#950, ADR 35 *Obstacles*, ADR 31 *A face spot and a ground spot*):
// picked in Dach, added at the ground spot from the menu and under the screen's middle from the
// Surroundings level's add list, listed there, moved, turned, copied and deleted. Every test names
// its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Obstacle, Operation } from "@sunreye/scene";
import { OBSTACLE_ACTIONS } from "../../../../../../packages/builder/src/editor/ground-adding.ts";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { dragHandle, micro, sizesOf, standing } from "./resize.harness.ts";
import { dragRing, fieldsOf } from "./transform.harness.ts";
import { applied } from "./line.harness.ts";
import { EMPTY, twoHouses } from "./selecting.harness.ts";

const RIGHT = { button: 2 } as const;

const OBSTACLES = ["add.box", "add.cylinder", "add.broadleaf", "add.conifer", "add.hedge"] as const;

/** A box in its usual size, 4 m along x and 1 m along z, 2 m high, its middle at (-8, 8): 1. */
const BOX: Operation = {
  op: "add",
  object: { kind: "obstacle", obstacle: { kind: "box" } },
  place: { ground: [-8, 8] },
};

/** A place on the box's top. */
const ON_BOX = [-8, 2, 8] as const;

/** The menu's actions. */
const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a click on an obstacle in Dach picks it, and from Module too, the level following", () => {
  const { editor } = bench(documentOf(BOX));

  clickAt(editor, ON_BOX);

  expect(editor.view.selection).toEqual([1]);
  expect(editor.view.inspected).toMatchObject([
    { id: 1, kind: "obstacle", values: { kind: "obstacle", obstacle: { kind: "box" } } },
  ]);
  expect(editor.view.outline.selected).toEqual([1]);

  key(editor, "escape");
  editor.filter("module");
  clickAt(editor, ON_BOX);

  expect(editor.view).toMatchObject({ level: "surroundings", selection: [1] });
});

test("in Select an obstacle's menu moves, turns, sizes, copies and deletes it", () => {
  const { editor, engine } = bench(documentOf(BOX));

  clickAt(editor, ON_BOX, RIGHT);

  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "editShape", why: "wrong_kind" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);

  editor.act("delete", "menu");

  expect(saved(engine)).toBe(documentOf().replace('"nextId":1', '"nextId":2'));
});

test("in Select a right click on empty ground in Dach offers the obstacles after the ready roofs", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, EMPTY, RIGHT);

  // The surroundings, car places and rack fields follow them (#951, #990).
  expect(menuOf(editor).slice(-9, -4)).toEqual([...OBSTACLES]);
  // The add list lists the same five, in this order.
  expect(OBSTACLE_ACTIONS).toEqual([...OBSTACLES]);

  // Where the filter picks no obstacles, the ground offers none.
  key(editor, "escape");
  editor.filter("module");
  clickAt(editor, EMPTY, RIGHT);

  expect(menuOf(editor)).toEqual([]);
});

test("in Select a tree chosen from the ground's menu stands with its middle at the ground spot, picked, in one undo step", () => {
  const { editor, engine, calls } = bench(twoHouses());
  const before = saved(engine);

  clickAt(editor, EMPTY, RIGHT);
  calls.length = 0;
  editor.act("add.conifer", "menu");

  const [added] = applied(calls);
  const ground = added?.op === "add" && "ground" in added.place ? added.place.ground : undefined;

  expect(added).toMatchObject({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "tree", crown: "conifer" } },
  });
  expect(ground?.map((at) => Math.round(at * 1e3) / 1e3)).toEqual([EMPTY[0], EMPTY[2]]);
  expect(editor.view.selection).toEqual([23]);
  expect(editor.view.properties).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before.replace('"nextId":23', '"nextId":24'));
});

test("in Select an obstacle from the Surroundings level's add list stands on the free ground nearest the screen's middle", () => {
  const { editor, calls } = bench();

  // The ground a right click at the canvas's middle strikes.
  pointer(editor, "down", [400, 300], RIGHT);
  pointer(editor, "up", [400, 300], RIGHT);
  editor.act("add.box", "menu");

  const [fromMenu] = applied(calls);

  key(editor, "z", { ctrl: true });
  editor.act("level.surroundings");

  expect(editor.view.obstacles).toBe(true);

  calls.length = 0;
  editor.act("add.hedge");

  const [fromList] = applied(calls);

  expect(fromList).toMatchObject({ op: "add", object: { obstacle: { kind: "hedge" } } });
  expect(fromList?.op === "add" ? fromList.place : undefined).toEqual(
    fromMenu?.op === "add" && "ground" in fromMenu.place
      ? { near: fromMenu.place.ground }
      : undefined,
  );
  expect(editor.view.selection).toEqual([2]);
});

test("in Select the Surroundings level lists the obstacles by kind, a row picking its obstacle", () => {
  const { editor } = bench(
    documentOf(BOX, {
      op: "add",
      object: { kind: "obstacle", obstacle: { kind: "tree" } },
      place: { ground: [5, 5] },
    }),
  );

  editor.act("level.surroundings");

  expect(editor.view.listed).toEqual([
    { id: 1, kind: "obstacle", name: "box", number: 1, depth: 0, pickable: true },
    { id: 2, kind: "obstacle", name: "tree", number: 1, depth: 0, pickable: true },
  ]);

  editor.select(2);

  expect(editor.view.selection).toEqual([2]);
});

test("in Rotate a copy of an obstacle Duplicate made is turned by the ring", () => {
  const { editor, engine, calls } = bench(documentOf(BOX));

  clickAt(editor, ON_BOX);
  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [1] }]);
  expect(editor.view.selection).toEqual([2]);

  key(editor, "r");
  pointer(editor, "up", dragRing(editor, [90]));

  const turned = engine.read([2]);
  const value = "refused" in turned ? undefined : turned.derived.get(2);

  expect(value?.kind === "obstacle" ? value.obstacle : undefined).toMatchObject({
    kind: "box",
    rotation: 90,
  });
});

/** A place to the micrometre. */
const placed = ([x, z]: readonly [number, number]): readonly [number, number] => [
  micro(x),
  micro(z),
];

/** `obstacle`, each number to the micrometre. */
function rounded(obstacle: Obstacle): Obstacle {
  const height = micro(obstacle.height);

  if (obstacle.kind === "cylinder" || obstacle.kind === "tree")
    return { ...obstacle, centre: placed(obstacle.centre), radius: micro(obstacle.radius), height };

  const turned = { corner: placed(obstacle.corner), depth: micro(obstacle.depth), height };
  const rotation = micro(obstacle.rotation);

  return obstacle.kind === "box"
    ? { ...obstacle, ...turned, width: micro(obstacle.width), rotation }
    : { ...obstacle, ...turned, length: micro(obstacle.length), rotation };
}

/** What the engine stores of obstacle `id`, each number to the micrometre. */
function stored(engine: ReturnType<typeof bench>["engine"], id: number): Obstacle | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "obstacle" ? rounded(value.obstacle) : undefined;
}

test("in Resize a box's handles size its width, depth and height, its corner kept, each drag one undo step", () => {
  const { editor, engine, calls } = bench(documentOf(BOX));

  clickAt(editor, ON_BOX);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["groundWidth", 1],
    ["groundDepth", 1],
    ["groundHeight", 1],
  ]);

  calls.length = 0;
  pointer(editor, "up", dragHandle(editor, "groundWidth", 1, [[1, 0, 0]]));

  expect(sizesOf(calls)).toEqual([4, 5]);
  expect(fieldsOf(editor)).toEqual([["width", 5]]);

  pointer(editor, "up", dragHandle(editor, "groundHeight", 1, [[0, 0.5, 0]]));
  pointer(editor, "up", dragHandle(editor, "groundDepth", 1, [[0, 0, 1]]));

  expect(fieldsOf(editor)).toEqual([["depth", 2]]);
  expect(stored(engine, 1)).toEqual({
    kind: "box",
    corner: [-10, 7.5],
    width: 5,
    depth: 2,
    height: 2.5,
    rotation: 0,
  });

  key(editor, "z", { ctrl: true });

  expect(stored(engine, 1)).toMatchObject({ depth: 1, height: 2.5 });
});

test("in Resize a tree's handles size its crown's radius and its height", () => {
  const { editor, engine } = bench(
    documentOf({
      op: "add",
      object: { kind: "obstacle", obstacle: { kind: "tree" } },
      place: { ground: [-8, 8] },
    }),
  );

  clickAt(editor, [-8, 8, 8]);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["groundRadius", 1],
    ["groundHeight", 1],
  ]);

  pointer(editor, "up", dragHandle(editor, "groundRadius", 1, [[0.5, 0, 0]]));

  expect(fieldsOf(editor)).toEqual([["radius", 2.5]]);
  expect(stored(engine, 1)).toMatchObject({ centre: [-8, 8], radius: 2.5, height: 8 });
});

test("in Select an obstacle's sizes, place and turn are typed in the inspector, each one undo step", () => {
  const { editor, engine } = bench(documentOf(BOX));

  clickAt(editor, ON_BOX);

  expect(editor.view.measured).toEqual({ id: 1, east: -8, south: 8 });

  editor.enter({ id: 1, field: "groundHeight", value: 3 });
  editor.enter({ id: 1, field: "east", value: -6 });
  editor.enter({ id: 1, field: "turn", value: 90 });

  // Turned a quarter about its middle, (-6, 8): its corner from the north-west to the north-east.
  expect(stored(engine, 1)).toEqual({
    kind: "box",
    corner: [-5.5, 6],
    width: 4,
    depth: 1,
    height: 3,
    rotation: 90,
  });
  expect(editor.view.measured).toEqual({ id: 1, east: -6, south: 8 });

  key(editor, "z", { ctrl: true });

  expect(stored(engine, 1)).toMatchObject({ corner: [-8, 7.5], rotation: 0 });
});
