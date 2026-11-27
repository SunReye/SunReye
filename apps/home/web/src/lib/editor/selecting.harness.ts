// Two houses for the selecting tests (#923): A round the origin, B east of it, each one building
// of one part with a flat roof, as the core stores them.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, read in place. */
import { pixelOf, type Pixel } from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import { bench, saved } from "./editor.harness.ts";

/** House A: building 1, part 2, points 3–6, edges and walls 7–10, roof face 11. */
export const A = { building: 1, part: 2, face: 11, meshes: [7, 8, 9, 10, 11] } as const;

/** House B: building 12, part 13, walls 18–21, roof face 22. */
export const B = { building: 12, part: 13, face: 22, meshes: [18, 19, 20, 21, 22] } as const;

/** A place on each house's roof, and one on A's south wall, seen from the opening camera. */
export const ON_A = [0, 3, 0.5] as const;
export const ON_B = [8, 3, 0.5] as const;
export const A_WALL = [0, 1.5, 2] as const;

/** Somewhere on the ground with nothing on it. */
export const EMPTY = [-8, 0, 8] as const;

/** Houses A and B as one stored document. */
export function twoHouses(): string {
  const { engine } = bench();

  engine.apply({
    op: "drawRectangle",
    corners: [
      [-2, 2],
      [2, -1],
    ],
    eaveHeight: 3,
  });
  engine.apply({
    op: "drawRectangle",
    corners: [
      [6, 2],
      [10, -1],
    ],
    eaveHeight: 3,
  });

  return saved(engine);
}

/** The corners of a box round house A on the canvas, `margin` pixels out. */
export function roundA(editor: Editor, margin: number): readonly [Pixel, Pixel] {
  const seen: Pixel[] = [];

  for (const x of [-2.5, 2.5])
    for (const y of [0, 3])
      for (const z of [-1.5, 2.5]) {
        const pixel = pixelOf(editor.view.camera, { width: 800, height: 600 }, [x, y, z]);

        if (pixel !== undefined) seen.push(pixel);
      }

  const xs = seen.map(([x]) => x);
  const ys = seen.map(([, y]) => y);

  return [
    [Math.min(...xs) - margin, Math.min(...ys) - margin],
    [Math.max(...xs) + margin, Math.max(...ys) + margin],
  ];
}
