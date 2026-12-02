/// <reference types="bun" />
// The context menu's keys and facts (ADR 31 *The menu*, #1016): the key each row shows and the facts
// line under its title. The groups are `menu-tree.test.ts`'s, the entries `menu.test.ts`'s.
import { expect, test } from "bun:test";
import { factsOf, keyOf } from "../../../../../../packages/builder/src/editor/menu-shape.ts";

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
