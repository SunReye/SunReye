// The aerial image's mesh (ADR 33): its corners lie where the reader put them, seen from above.
import { expect, test } from "bun:test";
import {
  type Intersection,
  LessEqualDepth,
  Raycaster,
  ShadowMaterial,
  Texture,
  Vector3,
} from "three";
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

test("every corner carries an up normal: the occlusion pass and the shadow's bias read it, and an image without one is drawn black", () => {
  const normal = aerialGeometry(CORNERS).getAttribute("normal");

  expect(normal.count).toBe(4);

  for (let corner = 0; corner < 4; corner++)
    expect([normal.getX(corner), normal.getY(corner), normal.getZ(corner)]).toEqual([0, 1, 0]);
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

test("its shadows lie on a second mesh over the same geometry, drawn after it and never picked", () => {
  const aerial = new Aerial();

  aerial.set(new Texture(), CORNERS);
  aerial.show(true);

  const { shadow, mesh } = aerial;
  const material = shadow.material;

  expect(shadow.geometry).toBe(mesh.geometry);
  expect(material).toBeInstanceOf(ShadowMaterial);
  expect(material.transparent).toBe(true);
  expect(material.depthWrite).toBe(false);
  expect(material.depthFunc).toBe(LessEqualDepth);
  expect(shadow.renderOrder).toBeGreaterThan(mesh.renderOrder);
  expect(shadow.receiveShadow).toBe(true);
  expect(shadow.castShadow).toBe(false);
  expect(shadow.visible).toBe(true);

  const hits: Intersection[] = [];

  shadow.raycast(new Raycaster(new Vector3(0, 5, 0), new Vector3(0, -1, 0)), hits);

  expect(hits).toEqual([]);

  aerial.show(false);

  expect(shadow.visible).toBe(false);

  aerial.show(true);
  aerial.clear();

  expect(shadow.visible).toBe(false);
});
