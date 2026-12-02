// The aerial image's mesh (ADR 33): its corners lie where the reader put them, seen from above.
import { expect, test } from "bun:test";
import { Texture } from "three";
import { Aerial, aerialGeometry, type Corners } from "./src/scene/aerial.ts";

// A square turned by the grid's convergence, as Wiesbaden's sample lies.
const CORNERS: Corners = [
  [-50.5239, -49.5079],
  [49.5083, -50.5235],
  [50.5229, 49.5078],
  [-49.5074, 50.5234],
];

test("each corner of the picture lies at its place, a little over the floor", () => {
  const position = aerialGeometry(CORNERS).getAttribute("position");

  const at = (corner: number): number[] => [
    position.getX(corner),
    position.getY(corner),
    position.getZ(corner),
  ];

  expect(at(0).map((v) => Math.round(v * 1e3) / 1e3)).toEqual([-50.524, 0.02, -49.508]);
  expect(at(2).map((v) => Math.round(v * 1e3) / 1e3)).toEqual([50.523, 0.02, 49.508]);
});

test("the picture's top is its north: the top corners carry the top of the texture", () => {
  const uv = aerialGeometry(CORNERS).getAttribute("uv");

  expect([0, 1].map((corner) => uv.getY(corner))).toEqual([1, 1]);
  expect([2, 3].map((corner) => uv.getY(corner))).toEqual([0, 0]);
});

test("its triangles face up", () => {
  const geometry = aerialGeometry(CORNERS);
  const [a, b, c] = [0, 1, 2].map((i) => geometry.getIndex()?.getX(i) ?? 0);
  const position = geometry.getAttribute("position");
  const point = (i: number): [number, number] => [position.getX(i), position.getZ(i)];
  const [ax, az] = point(a ?? 0);
  const [bx, bz] = point(b ?? 0);
  const [cx, cz] = point(c ?? 0);
  // Counter-clockwise seen from above (+y, looking down with z toward the viewer) has a negative
  // cross product in x and z.
  const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

  expect(cross).toBeLessThan(0);
});

test("shown before the image arrives, it is drawn once it has; cleared, it is not", () => {
  const aerial = new Aerial();

  aerial.show(true);

  expect(aerial.mesh.visible).toBe(false);

  aerial.set(new Texture(), CORNERS);

  expect(aerial.mesh.visible).toBe(true);

  aerial.show(false);

  expect(aerial.mesh.visible).toBe(false);

  aerial.show(true);
  aerial.clear();

  expect(aerial.mesh.visible).toBe(false);
});
