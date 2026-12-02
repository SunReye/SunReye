/// <reference types="bun" />
// Ground surfaces, fences and car places in the editor (#951, ADR 35 *Surroundings*, *Car
// places*, ADR 31 *A face spot and a ground spot*): picked in Dach, added at the ground spot from
// the menu and under the screen's middle from the Surroundings level's add list, listed there,
// and copied. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import {
  GROUND_ACTIONS,
  type Grounding,
} from "../../../../../../packages/builder/src/editor/ground-adding.ts";
import type { Item } from "../../../../../../packages/builder/src/editor/menu.ts";
import { bench, clickAt, documentOf, key, pointer } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { EMPTY, twoHouses } from "./selecting.harness.ts";

const RIGHT = { button: 2 } as const;

/** A lawn 5 × 5 m, its middle at (-8, 8): 1. */
const LAWN: Operation = {
  op: "add",
  object: { kind: "groundSurface" },
  place: { ground: [-8, 8] },
};

/** A car place 2.5 × 5 m, its middle at (8, 8): 2 beside the lawn. */
const PLACE: Operation = { op: "add", object: { kind: "carPlace" }, place: { ground: [8, 8] } };

/** A fence from (-2.5, -8) to (2.5, -8): 3, its points 4 and 5, its line 6. */
const FENCE: Operation = { op: "add", object: { kind: "fence" }, place: { ground: [0, -8] } };

/** Select's verbs on what stands on the ground, Edit shape where it has points. */
const verbs = (pointed: boolean): Item[] => [
  { action: "move" },
  { action: "rotate" },
  { action: "resize" },
  ...(pointed ? [{ action: "editShape" } as const] : []),
  { action: "duplicate" },
  { action: "delete" },
  { action: "properties" },
];

const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a click picks a ground surface, a car place and a fence in Dach, and from Module too, the level following", () => {
  const { editor } = bench(documentOf(LAWN, PLACE, FENCE));

  clickAt(editor, [-8, 0.01, 8]);

  expect(editor.view.selection).toEqual([1]);
  expect(editor.view.inspected).toMatchObject([{ id: 1, kind: "groundSurface" }]);

  clickAt(editor, [8, 0.02, 8]);

  expect(editor.view.inspected).toMatchObject([{ id: 2, kind: "carPlace" }]);

  clickAt(editor, [0, 1, -8]);

  expect(editor.view.inspected).toMatchObject([{ id: 3, kind: "fence" }]);

  key(editor, "escape");
  editor.filter("module");
  clickAt(editor, [-8, 0.01, 8]);

  expect(editor.view).toMatchObject({ level: "surroundings", selection: [1] });
});

test("in Select a ground item's menu moves, turns, sizes, copies and deletes it, and a fence's shapes it", () => {
  const { editor } = bench(documentOf(LAWN, FENCE));

  clickAt(editor, [-8, 0.01, 8], RIGHT);

  // A lawn lies flat: the ground's adds follow its verbs.
  expect(editor.view.menu?.items.slice(0, verbs(false).length)).toEqual(verbs(false));

  key(editor, "escape");
  clickAt(editor, [0, 1, -8], RIGHT);

  expect(editor.view.menu?.items).toEqual(verbs(true));
});

test("in Select the ground's menu offers a ground surface, a fence, a car place and a rack field after the obstacles, on a lawn too", () => {
  const { editor } = bench(documentOf(LAWN));

  const added: Grounding[] = [
    "add.groundSurface",
    "add.fence",
    "add.carPlace",
    "add.groundRackField",
  ];

  // Beside the lawn, which the camera frames.
  clickAt(editor, [-4.5, 0, 8], RIGHT);

  // The drawing tools come last.
  expect(menuOf(editor).slice(-8, -4)).toEqual(added);
  expect(GROUND_ACTIONS.slice(-4)).toEqual(added);

  // A right click on the lawn offers its verbs, and the ground under it.
  key(editor, "escape");
  clickAt(editor, [-8, 0.01, 8], RIGHT);

  expect(menuOf(editor).slice(-8, -4)).toEqual(added);
});

test("in Select a car place chosen from the ground's menu stands with its middle at the ground spot, picked", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, EMPTY, RIGHT);
  calls.length = 0;
  editor.act("add.carPlace", "menu");

  const [added] = applied(calls);
  const ground = added?.op === "add" && "ground" in added.place ? added.place.ground : undefined;

  expect(added).toMatchObject({ op: "add", object: { kind: "carPlace" } });
  expect(ground?.map((at) => Math.round(at * 1e3) / 1e3)).toEqual([EMPTY[0], EMPTY[2]]);
  expect(editor.view.selection).toEqual([23]);
  expect(editor.view.inspected).toMatchObject([{ id: 23, kind: "carPlace" }]);
});

test("in Select a ground surface and a fence from the Surroundings level's add list lie under the screen's middle", () => {
  const { editor, calls } = bench();

  editor.act("level.surroundings");
  editor.act("add.groundSurface");
  editor.act("add.fence");

  const [surface, fence] = applied(calls);

  expect(surface).toMatchObject({ op: "add", object: { kind: "groundSurface" } });
  expect(fence).toMatchObject({ op: "add", object: { kind: "fence" } });
  expect(fence?.op === "add" ? fence.place : undefined).toEqual(
    surface?.op === "add" ? surface.place : undefined,
  );
  // The fence's own id, not its points'.
  expect(editor.view.selection).toEqual([2]);
});

test("in Select the Surroundings level lists the ground items by kind, a row picking its item", () => {
  const { editor } = bench(documentOf(LAWN, PLACE, FENCE, LAWN));

  editor.act("level.surroundings");

  expect(editor.view.listed).toEqual([
    { id: 1, kind: "groundSurface", name: "groundSurface", number: 1, depth: 0, pickable: true },
    { id: 2, kind: "carPlace", name: "carPlace", number: 1, depth: 0, pickable: true },
    { id: 3, kind: "fence", name: "fence", number: 1, depth: 0, pickable: true },
    { id: 7, kind: "groundSurface", name: "groundSurface", number: 2, depth: 0, pickable: true },
  ]);

  editor.select(3);

  expect(editor.view.selection).toEqual([3]);
});

test("in Select Duplicate copies a car place and a fence and picks the copies", () => {
  const { editor, calls } = bench(documentOf(PLACE, FENCE));

  clickAt(editor, [8, 0.02, 8]);
  pointer(editor, "down", [0, 0]);
  calls.length = 0;
  key(editor, "d", { ctrl: true });

  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [1] }]);
  expect(editor.view.inspected).toMatchObject([{ kind: "carPlace" }]);

  clickAt(editor, [0, 1, -8]);
  key(editor, "d", { ctrl: true });

  expect(editor.view.inspected).toMatchObject([{ kind: "fence" }]);
  expect(editor.view.selection).toHaveLength(1);
});
