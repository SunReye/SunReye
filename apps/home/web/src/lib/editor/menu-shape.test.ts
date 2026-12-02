/// <reference types="bun" />
// The context menu's shape (ADR 31 *The menu*, #1016): its groups, the key each row shows and the
// facts line under its title. The entries themselves are `menu.test.ts`'s.
import { expect, test } from "bun:test";
import type { Item } from "../../../../../../packages/builder/src/editor/menu.ts";
import {
  factsOf,
  grouped,
  keyOf,
} from "../../../../../../packages/builder/src/editor/menu-shape.ts";

const MOVE: Item = { action: "move" };
const DUPLICATE: Item = { action: "duplicate" };
const DELETE: Item = { action: "delete" };

test("a menu's rows fall in four groups: transforms, the object's own actions, adds, then Duplicate and Delete", () => {
  const items: Item[] = [
    DELETE,
    { action: "add.window" },
    { action: "properties" },
    DUPLICATE,
    { action: "roof.satteldach" },
    MOVE,
    { action: "alignView" },
    { action: "resize" },
  ];

  expect(grouped(items).map((group) => group.map(({ action }) => action))).toEqual([
    ["move", "resize"],
    ["properties", "alignView"],
    ["add.window", "roof.satteldach"],
    ["duplicate", "delete"],
  ]);
});

test("a group with no row leaves no gap, and Delete stands after Duplicate", () => {
  expect(
    grouped([DELETE, MOVE, DUPLICATE]).map((group) => group.map(({ action }) => action)),
  ).toEqual([["move"], ["duplicate", "delete"]]);
  expect(grouped([])).toEqual([]);
});

test("each row shows the key that asks for its action, none where no key does", () => {
  expect(keyOf("move")).toBe("M");
  expect(keyOf("editShape")).toBe("E");
  expect(keyOf("duplicate")).toBe("Strg D");
  expect(keyOf("delete")).toBe("Entf");
  expect(keyOf("properties")).toBeUndefined();
  expect(keyOf("add.window")).toBeUndefined();
});

test("a part's facts are its eave and ridge heights, an opening's its size, in metres", () => {
  expect(factsOf({ kind: "part", eaveHeight: 3, ridgeHeight: 7 })).toBe(
    "Traufe 3,00 m · First 7,00 m",
  );
  expect(
    factsOf({
      kind: "opening",
      opening: "window",
      part: 1,
      edge: 2,
      offset: 1,
      width: 1.2,
      height: 1.4,
      sill: 0.9,
      needsNewPlace: false,
    }),
  ).toBe("1,20 × 1,40 m");
});

test("a kind without facts has none, rather than a number the engine does not answer", () => {
  expect(factsOf({ kind: "point", x: 1, z: 2 })).toBeUndefined();
  expect(factsOf()).toBeUndefined();
});
