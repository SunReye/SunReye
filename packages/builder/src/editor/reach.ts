// Which of the mode's handles a press is on (ADR 31, ADR 35 *Touch*): the nearest on the canvas
// within its 44 px touch target. Loads no three.js.
import { pixelOf, type Camera, type Canvas, type Pixel, type Vec3 } from "./camera.ts";
import type { Handle } from "./gizmo.ts";

/** Points the ring is judged by. */
const RING_STEPS = 48;

/** Half a handle's touch target, in pixels: the target is 44 px (ADR 35 *Touch*). */
const REACH = 22;

/** The pixels a handle is judged by: a line's ends, the ring's points in order, or the one
 * place it stands at. */
function traced(handle: Handle): readonly Vec3[] {
  if (handle.handle === "arrow" || handle.handle === "line") return [handle.from, handle.to];

  if (handle.handle !== "ring") return [handle.at];

  const { centre, radius } = handle;

  return Array.from({ length: RING_STEPS + 1 }, (_, step): Vec3 => {
    const turn = (step / RING_STEPS) * 2 * Math.PI;

    return [centre[0] + Math.sin(turn) * radius, centre[1], centre[2] - Math.cos(turn) * radius];
  });
}

/** Pixels from `pixel` to the segment from `a` to `b`. */
function toSegment([x, y]: Pixel, a: Pixel, b: Pixel): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const square = dx * dx + dy * dy;

  const t =
    square === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / square));

  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

/** How far in pixels `handle` shows from `pixel`. */
function reachOf(handle: Handle, camera: Camera, canvas: Canvas, pixel: Pixel): number {
  // A pixel is a pair: flattening would spill it.
  const seen = traced(handle).flatMap((point) => {
    const shown = pixelOf(camera, canvas, point);

    return shown === undefined ? [] : [shown];
  });

  const [first] = seen;

  if (first === undefined) return Infinity;

  if (seen.length === 1) return toSegment(pixel, first, first);

  return Math.min(...seen.slice(1).map((point, at) => toSegment(pixel, seen[at] ?? point, point)));
}

/** Where a press is judged from. */
interface Press {
  readonly camera: Camera;
  readonly canvas: Canvas;
  readonly pixel: Pixel;
}

/** The nearest of `handles` within its touch target of the press. */
function nearestOf(
  handles: readonly Handle[],
  { camera, canvas, pixel }: Press,
): Handle | undefined {
  let nearest: Handle | undefined;
  let best = REACH;

  for (const handle of handles) {
    const reach = reachOf(handle, camera, canvas, pixel);

    if (reach <= best) [nearest, best] = [handle, reach];
  }

  return nearest;
}

/** The handle a press at `pixel` is on: the nearest within its touch target. A corner is its
 * point's: Edit shape's edge takes a press only where no other handle is in reach. */
export function handleAt(
  handles: readonly Handle[],
  camera: Camera,
  canvas: Canvas,
  pixel: Pixel,
): Handle | undefined {
  const press = { camera, canvas, pixel };
  const edges = handles.filter(({ handle }) => handle === "line");

  return (
    nearestOf(
      handles.filter(({ handle }) => handle !== "line"),
      press,
    ) ?? nearestOf(edges, press)
  );
}
