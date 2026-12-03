// The occlusion bake's detail on the benchmark house (ADR 35 Occlusion bake, #1051): splitting
// the ground onto its own 512² map and giving the buildings 2048² gives a house wall at least
// 2.5× the texels per metre a single 1024² map gave it.
import { afterEach, expect, test } from "vitest";
import { openEngine } from "@sunreye/scene";
import { type BufferGeometry, Matrix4, Vector3 } from "three";
import { covered } from "../../../../../../packages/builder/src/editor/baked.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import {
  atlas,
  freed,
  type Atlas,
} from "../../../../../../packages/builder/src/scene/occlusion-bake.ts";
import { REACH } from "../../../../../../packages/builder/src/scene/occlusion-shaders.ts";
import house from "../../../../../../crates/scene/benches/operations/house.json?raw";
import { done, wasm } from "./canvas.harness.ts";

let renderer: Renderer | undefined;

afterEach(() => {
  renderer?.dispose();
  renderer = undefined;
});

/** Texels per metre across the upright wall triangles of `laid`, from world and UV area. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry and matrices.
function wallTexelsPerMetre(laid: Atlas): number {
  let worldArea = 0;
  let uvArea = 0;

  for (const [i, geometry] of laid.receivers.entries()) {
    const { world, texels } = wallAreas(geometry, laid.places[i] ?? new Matrix4(), laid.side);

    worldArea += world;
    uvArea += texels;
  }

  return Math.sqrt(uvArea / worldArea);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js geometry and matrix.
function wallAreas(geometry: BufferGeometry, place: Matrix4, side: number) {
  const pos = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv1");
  const { index } = geometry;
  const count = index?.count ?? pos.count;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const [ab, ac, cross] = [new Vector3(), new Vector3(), new Vector3()];
  let world = 0;
  let texels = 0;

  for (let i = 0; i < count; i += 3) {
    const [i0, i1, i2] = [
      index?.getX(i) ?? i,
      index?.getX(i + 1) ?? i + 1,
      index?.getX(i + 2) ?? i + 2,
    ];

    a.fromBufferAttribute(pos, i0).applyMatrix4(place);
    b.fromBufferAttribute(pos, i1).applyMatrix4(place);
    c.fromBufferAttribute(pos, i2).applyMatrix4(place);
    cross.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));

    const area = cross.length() * 0.5;

    // Upright wall triangles: normal within ~3° of horizontal.
    if (area < 1e-6 || Math.abs(cross.y) / (area * 2) > 0.05) continue;

    const [du1, dv1] = [uv.getX(i1) - uv.getX(i0), uv.getY(i1) - uv.getY(i0)];
    const [du2, dv2] = [uv.getX(i2) - uv.getX(i0), uv.getY(i2) - uv.getY(i0)];

    world += area;
    texels += Math.abs(du1 * dv2 - dv1 * du2) * 0.5 * side * side;
  }

  return { world, texels };
}

test("on the benchmark house a wall gets at least 2.5× the texels per metre a single 1024² map gave it", () => {
  renderer = new Renderer(document.createElement("canvas"));
  renderer.show(done(openEngine(wasm).load(house)));

  const meshes = covered(renderer.baking().model);
  const before = atlas(meshes, { side: 1024, margin: REACH });
  const after = atlas(meshes);
  const [beforeDensity, afterDensity] = [wallTexelsPerMetre(before), wallTexelsPerMetre(after)];

  freed(before);
  freed(after);

  expect(afterDensity).toBeGreaterThanOrEqual(beforeDensity * 2.5);
});
