// The gizmo under test (#924): where each handle shows on the canvas, and drags of it to places
// in the scene, through the pixels the camera shows them at.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import {
  pixelOf,
  type Pixel,
  type Vec3,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Operation } from "@sunreye/scene";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { bench, pointer, saved, type Init } from "./editor.harness.ts";
import { twoHouses } from "./selecting.harness.ts";

const CANVAS = { width: 800, height: 600 } as const;

/** A handle by name: an arrow by its axis. */
export type Named = "x" | "z" | "eave" | Exclude<Handle["handle"], "arrow">;

const nameOf = (handle: Handle): Named => (handle.handle === "arrow" ? handle.axis : handle.handle);

/** The names of the handles shown. */
export const shownHandles = (editor: Editor): Named[] => editor.view.handles.map(nameOf);

/** Where the camera now shows `point`. */
function seen(editor: Editor, point: Vec3): Pixel {
  const pixel = pixelOf(editor.view.camera, CANVAS, point);

  if (pixel === undefined) throw new RangeError("not in view");

  return pixel;
}

function handleOf(editor: Editor, name: Named): Handle {
  const handle = editor.view.handles.find((each) => nameOf(each) === name);

  if (handle === undefined) throw new RangeError(`no ${name} handle`);

  return handle;
}

/** Presses at the first place and moves through the others, without letting go; answers the
 * last pixel. */
function through(editor: Editor, places: readonly Vec3[], init: Init): Pixel {
  const [first, ...rest] = places.map((place) => seen(editor, place));
  let last = first ?? [0, 0];

  pointer(editor, "down", last, init);

  for (const pixel of rest) {
    last = pixel;
    pointer(editor, "move", pixel, init);
  }

  return last;
}

/** Drags the arrow `axis` from three quarters out along it, to each distance in turn, metres. */
export function dragArrow(
  editor: Editor,
  axis: "x" | "z" | "eave",
  distances: readonly number[],
  init: Init = {},
): Pixel {
  const handle = handleOf(editor, axis);

  if (handle.handle !== "arrow") throw new TypeError(axis);

  const { from, to } = handle;

  const grab: Vec3 = [
    from[0] + (to[0] - from[0]) * 0.75,
    from[1],
    from[2] + (to[2] - from[2]) * 0.75,
  ];

  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const unit = [(to[0] - from[0]) / length, 0, (to[2] - from[2]) / length] as const;

  return through(
    editor,
    [0, ...distances].map((d): Vec3 => [grab[0] + unit[0] * d, grab[1], grab[2] + unit[2] * d]),
    init,
  );
}

/** Drags the free handle from its middle by each offset in turn, x and z. */
export function dragFree(
  editor: Editor,
  offsets: readonly (readonly [number, number])[],
  init: Init = {},
): Pixel {
  const handle = handleOf(editor, "free");

  if (handle.handle !== "free") throw new TypeError("free");

  const { at } = handle;

  return through(
    editor,
    [[0, 0] as const, ...offsets].map(([x, z]): Vec3 => [at[0] + x, at[1], at[2] + z]),
    init,
  );
}

/** Drags the ring from its east point through each angle in turn, degrees clockwise from above. */
export function dragRing(editor: Editor, angles: readonly number[], init: Init = {}): Pixel {
  const handle = handleOf(editor, "ring");

  if (handle.handle !== "ring") throw new TypeError("ring");

  const { centre, radius } = handle;

  return through(
    editor,
    [0, ...angles].map((angle): Vec3 => {
      const turn = ((90 + angle) * Math.PI) / 180;

      return [centre[0] + Math.sin(turn) * radius, centre[1], centre[2] - Math.cos(turn) * radius];
    }),
    init,
  );
}

/** The value box's fields, each value to the micrometre. */
export const fieldsOf = (editor: Editor): [string, number][] | undefined =>
  editor.view.values?.fields.map(({ name, value }) => [name, Math.round(value * 1e6) / 1e6 + 0]);

/** Houses A and B after `operation` by the engine alone, as a document. */
export function reference(operation: Operation): string {
  const { engine } = bench(twoHouses());
  const answer = engine.apply(operation);

  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return saved(engine);
}
