// The ambient occlusion's surfaces (ADR 20 Look, ADR 35 Night): the light a lit pane spills is
// added over what it lies on, and is no surface the occlusion draws.
import { expect, test } from "bun:test";
import { BoxGeometry, Mesh, Scene } from "three";
import { Glow } from "./src/editor/glow.ts";
import { asSurfaces } from "./src/scene/occlusion-pass.ts";
import { clay } from "./src/scene/materials.ts";

function lit() {
  const glow = new Glow();
  const wall = new Mesh(new BoxGeometry(), clay());
  const scene = new Scene().add(wall, glow.spill);

  glow.light(1);

  return { scene, wall, spill: glow.spill };
}

test("the occlusion draws the walls but not the spill: drawn with no normals of its own, it showed as a black box under each lit pane", () => {
  const { scene, wall, spill } = lit();
  let seen: boolean[] = [];

  asSurfaces(scene, () => {
    seen = [wall.visible, spill.visible];
  });

  expect(seen).toEqual([true, false]);
});

test("the spill shows again once the occlusion is drawn", () => {
  const { scene, spill } = lit();

  asSurfaces(scene, () => {});

  expect(spill.visible).toBe(true);
});

test("a spill out by day stays out after the occlusion", () => {
  const { scene, spill } = lit();

  spill.visible = false;
  asSurfaces(scene, () => {});

  expect(spill.visible).toBe(false);
});
