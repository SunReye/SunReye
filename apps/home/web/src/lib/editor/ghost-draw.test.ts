/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
// Lay row's ghost drawn (ADR 31 *The ghost*, #966): one translucent panel over where a tap would
// lay its module, the selection's blue, red where it would not fit, beside the model as an
// overlay; none without a ghost.
import { expect, test } from "bun:test";
import { type BufferGeometry, Mesh, MeshBasicMaterial } from "three";
import type { Landed } from "@sunreye/scene";
import { Marks } from "../../../../../../packages/builder/src/editor/marks.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";

const GHOST: Landed = { corner: [1, 3, 7], across: [1.134, 0, 0], up: [0, 1.2, -1.2] };

/** The ghost's panels shown: overlay meshes with a basic, translucent material. */
function panels(marks: Marks): Mesh<BufferGeometry, MeshBasicMaterial>[] {
  return marks.overlays.filter(
    (overlay): overlay is Mesh<BufferGeometry, MeshBasicMaterial> =>
      overlay instanceof Mesh &&
      overlay.visible &&
      overlay.material instanceof MeshBasicMaterial &&
      overlay.material.transparent &&
      overlay.userData["ghost"] === true,
  );
}

const colourOf = (marks: Marks): string | undefined =>
  panels(marks)[0]?.material.color.getHexString();

test("the ghost is one translucent panel over its place, red where refused, gone without one", () => {
  const model = new Model();
  const marks = new Marks(model.solids, model.modules, []);

  expect(panels(marks)).toEqual([]);

  marks.ghost(GHOST);

  const [panel] = panels(marks);
  const at = panel?.geometry.getAttribute("position");

  // Four corners, over the panel's top: the first at its corner, the next across it.
  expect(at?.count).toBe(4);
  expect(at?.getX(1)).toBeCloseTo(2.134, 3);
  expect(colourOf(marks)).toBe("3b82f6");

  marks.ghost({ ...GHOST, refused: { code: "overlapping_module", ids: [15] } });

  expect(colourOf(marks)).toBe("ef4444");

  marks.ghost();

  expect(panels(marks)).toEqual([]);
});
