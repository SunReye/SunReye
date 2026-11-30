/// <reference types="bun" />
// The roof a selected face keeps free (ADR 35, #957), shaded: its triangles drawn as one mesh over
// the roof, hidden without any.
import { expect, test } from "bun:test";
import type { Triangle } from "@sunreye/scene";
import { KeptShade } from "../../../../../../packages/builder/src/editor/kept-shade.ts";

const BAND: readonly Triangle[] = [
  [
    [0, 3, 8],
    [10, 3, 8],
    [10, 3.3, 7.7],
  ],
  [
    [0, 3, 8],
    [10, 3.3, 7.7],
    [0, 3.3, 7.7],
  ],
];

test("the kept-free roof is one mesh of its triangles, hidden without any", () => {
  const shade = new KeptShade();

  expect(shade.mesh.visible).toBe(false);

  shade.show(BAND);

  expect(shade.mesh.visible).toBe(true);
  expect(shade.mesh.geometry.getAttribute("position").count).toBe(6);
  expect(shade.mesh.geometry.getAttribute("position").getY(5)).toBeCloseTo(3.3);

  shade.show();

  expect(shade.mesh.visible).toBe(false);
});
