// The aerial image's look in the studio (ADR 33, ADR 35 *Look*): while it shows, the studio floor
// draws nothing, since the two lie a hair apart and fight in the depth buffer, and the model's
// shadow is drawn on a mesh of the image's own geometry; put away, the floor is back.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
import "../../app.css";
import { PerspectiveCamera } from "three";
import { expect, test } from "vitest";
import { Stage } from "../../../../../../packages/builder/src/editor/stage.svelte.ts";

const CORNERS = [
  [-50, -50],
  [50, -50],
  [50, 50],
  [-50, 50],
] as const;

/** A studio on a canvas of its own, and the meshes of it a person sees the ground in. */
function staged() {
  const stage = new Stage(
    document.createElement("canvas"),
    new PerspectiveCamera(),
    true,
    () => {},
    () => false,
  );

  const named = (name: string) => stage.studio.scene.children.find((each) => each.name === name);

  return {
    stage,
    floor: () => named("floor"),
    image: () => named("aerial"),
    shadow: () => named("aerial-shadow"),
  };
}

const PICTURE = new ImageData(1, 1);

test("the floor gives way to the image while it shows, and is back when it is put away", () => {
  const { stage, floor, image, shadow } = staged();

  expect(floor()?.visible).toBe(true);

  stage.lay({ image: PICTURE, corners: CORNERS });

  // Laid but not asked for: the floor stays.
  expect(floor()?.visible).toBe(true);

  stage.show(true);

  expect(image()?.visible).toBe(true);
  expect(shadow()?.visible).toBe(true);
  expect(floor()?.visible).toBe(false);

  stage.show(false);

  expect(floor()?.visible).toBe(true);
  expect(shadow()?.visible).toBe(false);

  stage.show(true);
  stage.lay();

  // No image, no floor given up.
  expect(floor()?.visible).toBe(true);

  stage.dispose();
});
