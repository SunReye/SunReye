// An opening's handles (ADR 35 *Openings*, #945). In Move one in its middle slides it along its
// wall, a window up and down too; in Resize one on its far side sizes its width and one on its
// top its height. Each stands where the engine reads the opening, and the engine keeps what a
// drag asks on its wall. Loads no three.js.
import type { Derived, Id, OpeningKind } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Gesture } from "./gesture.ts";
import { onUpright } from "./rays.ts";
import { gone } from "./sizes.ts";

export type Opening = Extract<Derived, { readonly kind: "opening" }>;

/** A handle on the opening `id`. `along` is the level direction its wall runs, 1 long. */
export type OpeningHandle =
  /** In its middle. `up` where it goes up and down too: a door stays on the ground. */
  | {
      readonly handle: "slide";
      readonly id: Id;
      readonly at: Vec3;
      readonly along: Vec3;
      readonly up: boolean;
    }
  /** On its far side, half way up. */
  | {
      readonly handle: "width";
      readonly id: Id;
      readonly at: Vec3;
      readonly along: Vec3;
      readonly width: number;
    }
  /** On its top, in the middle. */
  | { readonly handle: "height"; readonly id: Id; readonly at: Vec3; readonly height: number };

type Of<Kind extends OpeningHandle["handle"]> = Readonly<
  Extract<OpeningHandle, { readonly handle: Kind }>
>;

const NAMES = new Set(["slide", "width", "height"]);

const DOORS = new Set<OpeningKind>(["frontDoor", "garageDoor"]);

const UP: Vec3 = [0, 1, 0];

/** Whether `handle` is one of an opening's. */
export const onOpening = (handle: { readonly handle: string }): handle is OpeningHandle =>
  NAMES.has(handle.handle);

/** The handles of `mode` on the opening `id` as the engine reads it; none in a mode that has
 * none for it, and none on one whose wall is gone. */
export function openingHandles(mode: Mode, id: Id, opening: Opening): readonly OpeningHandle[] {
  const { at, along, width, height } = opening;

  if (at === undefined || along === undefined) return [];

  const axis: Vec3 = [along[0], 0, along[1]];

  /** The place `run` metres along from its low corner at the wall's start, `rise` metres up. */
  const place = (run: number, rise: number): Vec3 => [
    at[0] + axis[0] * run,
    at[1] + rise,
    at[2] + axis[2] * run,
  ];

  if (mode === "move") {
    const up = !DOORS.has(opening.opening);

    return [{ handle: "slide", id, at: place(width / 2, height / 2), along: axis, up }];
  }

  if (mode !== "resize") return [];

  return [
    { handle: "width", id, at: place(width, height / 2), along: axis, width },
    { handle: "height", id, at: place(width / 2, height), height },
  ];
}

/** The slide's drag: how far along its wall the pointer went, and how far up. */
function slid({ id, at, along, up }: Of<"slide">, ray: Ray): Gesture | undefined {
  const start = onUpright(ray, at, along);

  if (start === undefined) return undefined;

  return {
    names: up ? ["distance", "rise"] : ["distance"],
    start: up ? [0, 0] : [0],
    at: (now) => {
      const reached = onUpright(now, at, along);
      const went = reached && [reached[0] - start[0], reached[1] - start[1]];

      return went?.slice(0, up ? 2 : 1);
    },
    operation: ([distance = 0, rise]) => ({
      op: "move",
      ids: [id],
      offset: [along[0] * distance, along[2] * distance],
      ...(rise !== undefined && { up: rise }),
    }),
  };
}

/** A size's drag: the size the engine read, and as much more as the pointer went along `axis`. */
function stretched(handle: Of<"width" | "height">, size: number, axis: Vec3, ray: Ray): Gesture {
  const went = gone(ray, handle.at, axis);

  return {
    names: [handle.handle === "width" ? "width" : "tall"],
    start: [size],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [size + by];
    },
    operation: ([to = size]) => ({
      op: "resize",
      id: handle.id,
      handle: handle.handle,
      value: to,
    }),
  };
}

/** The gesture of a press on an opening's `handle` along `ray`. */
export function openingGesture(handle: OpeningHandle, ray: Ray): Gesture | undefined {
  if (handle.handle === "slide") return slid(handle, ray);

  return handle.handle === "width"
    ? stretched(handle, handle.width, handle.along, ray)
    : stretched(handle, handle.height, UP, ray);
}
