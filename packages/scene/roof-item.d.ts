// Roof items (ADR 35): what `add` adds of one, and what the engine reads of it beside `Derived`
// in `engine.d.ts`.

import type { Position } from "./engine.d.ts";
import type { Id, Orientation } from "./names.d.ts";

/** A roof chimney `add` adds, 0.6 m by 0.6 m and 1 m high where a size is left out: an upright
 * box on a roof face, level, its width across the slope and its depth along the fall line, its
 * height over the roof where its upper side meets it. */
export interface AddedChimney {
  readonly kind: "roofChimney";
  readonly width?: number;
  readonly depth?: number;
  readonly height?: number;
}

/** A roof window `add` adds, 0.78 m wide and 1.18 m long where a size is left out: a flat pane
 * lying flush in a roof face, its width across the slope and its length up it on the roof. */
export interface AddedRoofWindow {
  readonly kind: "roofWindow";
  readonly width?: number;
  readonly length?: number;
}

/** Existing PV `add` adds: modules already on a roof face that stay, one rectangle with the sizes
 * of a roof window's. The builder does not add it. */
export interface AddedExistingPv {
  readonly kind: "existingPv";
  readonly width: number;
  readonly length: number;
}

/** A rack field `add` adds at a face spot on a level roof face (ADR 35 *Racks*): rows of modules
 * tilted off the face, facing south. Left out: the type laid last, else the document's first;
 * portrait; 15°; rows apart by their depth and twice their rise; four columns and two rows. */
export interface AddedRackField {
  readonly kind: "rackField";
  readonly width?: number;
  readonly length?: number;
  readonly tilt?: number;
  readonly spacing?: number;
  readonly orientation?: Orientation;
  readonly moduleType?: Id;
}

/** A roof item only a place: its face's part and its plan position on it. */
export interface RoofItemValues {
  readonly kind: "roofItem";
  readonly part: Id;
  readonly face: Id;
  readonly centre: readonly [number, number];
  readonly needsNewPlace: boolean;
}

/** A roof chimney: an upright box on a roof face. Its mesh is under its id; a ray strikes it as a
 * `roofItem`. */
export interface RoofChimneyValues {
  readonly kind: "roofChimney";
  readonly part: Id;
  readonly face: Id;
  /** Its plan position, x and z: its height is its face's there. */
  readonly centre: readonly [number, number];
  /** Level, across the slope, then along the fall line, and its height over the roof where its
   * upper side meets it. */
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** Degrees turned in its face, clockwise seen from above with the eave below. On a level face
   * the eave is its laying frame's: its longest edge. */
  readonly turn: number;
  /** Its foot on the roof, from its own lower left, counter-clockwise seen from above: its
   * width runs from the first corner to the second, its depth from the second to the third. None
   * where its face is gone. */
  readonly footing?: readonly [Position, Position, Position, Position];
  /** The height of its level top. */
  readonly top?: number;
  /** Its face is gone, or no longer holds it wholly. */
  readonly needsNewPlace: boolean;
}

/** A roof window: a flat pane in a roof face. Its mesh is under its id, a clay frame round
 * glass lying 1.5 to 3 cm proud of the roof; a ray strikes it as a `roofItem`. */
export interface RoofWindowValues {
  readonly kind: "roofWindow";
  readonly part: Id;
  readonly face: Id;
  /** Its plan position, x and z: its height is its face's there. */
  readonly centre: readonly [number, number];
  /** Across the slope, and up it on the roof: seen from above it is as much shorter as the
   * pitch makes it. */
  readonly width: number;
  readonly length: number;
  /** Degrees turned in its face, clockwise seen from above with the eave below. */
  readonly turn: number;
  /** Its pane's corners on the roof, from its own lower left, counter-clockwise seen from above.
   * None where its face is gone. */
  readonly footing?: readonly [Position, Position, Position, Position];
  /** Its face is gone, or no longer holds it wholly or free of what it may not overlap. */
  readonly needsNewPlace: boolean;
}

/** Existing PV: a dark field of modules on a roof face, never turned. Its mesh is under its id;
 * a ray strikes it as a `roofItem`. */
export interface ExistingPvValues {
  readonly kind: "existingPv";
  readonly part: Id;
  readonly face: Id;
  readonly centre: readonly [number, number];
  readonly width: number;
  readonly length: number;
  readonly footing?: readonly [Position, Position, Position, Position];
  readonly needsNewPlace: boolean;
}

/** A rack field: rows of modules tilted off a level roof face, or off level ground inside an
 * outline of its own, made from its recipe. Its modules are read and drawn as every module is,
 * each naming it as its `field`; on a roof it draws nothing of its own, on the ground a flat
 * footprint, struck as a `groundRackField`. */
export interface RackFieldValues {
  readonly kind: "rackField";
  /** The part and the roof face it lies on; none on the ground. */
  readonly part?: Id;
  readonly face?: Id;
  readonly centre: readonly [number, number];
  /** Metres along its rows, and back from its front row's front edge, seen from above. */
  readonly width: number;
  readonly length: number;
  /** Degrees turned in its face, clockwise seen from above. */
  readonly turn: number;
  readonly moduleType: Id;
  /** Degrees its modules rise off the face. */
  readonly tilt: number;
  /** Metres from one row's front edge to the next's, seen from above. */
  readonly spacing: number;
  readonly orientation: Orientation;
  readonly backToBack: boolean;
  /** Its modules' ids, row by row from its front, each from its left; null at a place left out. */
  readonly modules: readonly (readonly (Id | null)[])[];
  /** The azimuth its modules face, in degrees: 0 south, −90 east, 90 west. None where its face is
   * gone. */
  readonly azimuth?: number;
  /** Its rectangle's corners on the roof, from its front left, counter-clockwise seen from above.
   * None where its face is gone. */
  readonly footing?: readonly [Position, Position, Position, Position];
  /** Its face is gone, pitched, or no longer holds it clear of its setback and what lies there; on
   * the ground, it stands inside a building's wall line. */
  readonly needsNewPlace: boolean;
}

/** What the engine derives of a roof item of a kind. */
export type RoofItemDerived =
  | RoofChimneyValues
  | RoofWindowValues
  | ExistingPvValues
  | RackFieldValues;

/** What kind of element a ray strikes: only these have a surface, an item before its wall. A roof
 * chimney and a roof window are a `roofItem`; existing PV, which is picked, read and deleted only,
 * is its own. Declared here as `engine.d.ts` is at its line cap. */
export type Struck =
  | "face"
  | "wall"
  | "opening"
  | "roofItem"
  | "existingPv"
  | "balcony"
  | "obstacle"
  | "groundSurface"
  | "carPlace"
  | "fence"
  | "groundRackField"
  | "module"
  | "inverter"
  | "battery"
  | "meter"
  | "wallbox"
  | "grid";
