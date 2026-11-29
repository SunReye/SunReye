// What a drag of each of Resize's handles makes of the pointer (ADR 31, #925): its size in the
// value box, a length, a pitch or a height as the engine read it, and the Resize that asks for
// it. A typed size and a dragged one send the same operation.
import type { Ray, Vec3 } from "./camera.ts";
import type { Gesture } from "./gesture.ts";
import type { Sizer } from "./gizmo.ts";
import { along, onLevel } from "./rays.ts";

type Of<Kind extends Sizer["handle"]> = Readonly<Extract<Sizer, { readonly handle: Kind }>>;

const UP: Vec3 = [0, 1, 0];

/** How far a ray has gone along `axis` through `from` since `first`; none where either runs
 * along the axis, as a camera straight above sees a height. */
export function gone(first: Ray, from: Vec3, axis: Vec3): (now: Ray) => number | undefined {
  const start = along(first, from, axis);

  return (now) => {
    const reached = along(now, from, axis);

    return start === undefined || reached === undefined ? undefined : reached - start;
  };
}

/** What the reach behind an edge going `outward` is called: the building's length where it goes
 * more east or west, its width where more north or south. */
const sideOf = (outward: Vec3): "length" | "width" =>
  Math.abs(outward[0]) >= Math.abs(outward[2]) ? "length" : "width";

/** A corner's two sides by name, in their order where both go the same way. */
function sidesOf(outward: readonly Vec3[]): ("length" | "width")[] {
  const names = outward.map((out) => sideOf(out));

  return names.length === 2 && names[0] === names[1] ? ["length", "width"] : names;
}

/** An edge's drag: how far the building reaches behind it, the edge going out as far. */
function edged({ id, building, at, outward, length }: Of<"edge">, ray: Ray): Gesture {
  const went = gone(ray, at, outward);

  return {
    names: [sideOf(outward)],
    start: [length],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [length + by];
    },
    operation: ([to = length]) => ({
      op: "resize",
      id: building,
      handle: "edge",
      edge: id,
      value: to - length,
    }),
  };
}

/** The plan offset that goes `pulls` along each of `outward` at once: where two edges meet,
 * the place both pulls take their corner to. */
function landing(outward: readonly Vec3[], pulls: readonly number[]): readonly [number, number] {
  const [first = UP, second] = outward;
  const [a = 0, b = 0] = pulls;

  if (second === undefined) return [first[0] * a, first[2] * a];

  const across = first[0] * second[2] - first[2] * second[0];

  return [(a * second[2] - b * first[2]) / across, (first[0] * b - second[0] * a) / across];
}

/** A corner's drag: how far the building reaches behind each of its edges, both going out. */
function cornered({ id, building, at, outward, lengths }: Of<"corner">, ray: Ray): Gesture {
  const start = onLevel(ray, at[1]);

  return {
    names: sidesOf(outward),
    start: lengths,
    at: (now) => {
      const reached = onLevel(now, at[1]);
      const by = start && reached && ([reached[0] - start[0], reached[1] - start[1]] as const);

      return (
        by && outward.map((out, side) => (lengths[side] ?? 0) + by[0] * out[0] + by[1] * out[2])
      );
    },
    operation: (to) => ({
      op: "resize",
      id: building,
      handle: "corner",
      corner: id,
      value: landing(
        outward,
        lengths.map((length, side) => (to[side] ?? length) - length),
      ),
    }),
  };
}

const degrees = (radians: number): number => (radians * 180) / Math.PI;

/** A pitch handle's drag: the face's pitch with its middle as far up or down as the pointer,
 * its low edge kept. */
function pitched({ id, building, at, pitch, rise }: Of<"pitch">, ray: Ray): Gesture {
  const went = gone(ray, at, UP);
  const slope = Math.tan((pitch * Math.PI) / 180);

  return {
    names: ["pitch"],
    start: [pitch],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [degrees(Math.atan((slope * (rise + by)) / rise))];
    },
    operation: ([to = pitch]) => ({
      op: "resize",
      id: building,
      handle: "pitch",
      face: id,
      value: to,
    }),
  };
}

/** The eave-height handle's drag: the part's eave height, as far up or down as the pointer. */
function raised({ id, building, at, height }: Of<"eaveHeight">, ray: Ray): Gesture {
  const went = gone(ray, at, UP);

  return {
    names: ["height"],
    start: [height],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [height + by];
    },
    operation: ([to = height]) => ({
      op: "resize",
      id: building,
      handle: "eaveHeight",
      part: id,
      value: to,
    }),
  };
}

/** The gesture of a press on Resize's `handle` along `ray`. */
export function sized(handle: Readonly<Sizer>, ray: Ray): Gesture {
  if (handle.handle === "edge") return edged(handle, ray);

  if (handle.handle === "corner") return cornered(handle, ray);

  return handle.handle === "pitch" ? pitched(handle, ray) : raised(handle, ray);
}
