// What the engine's operations name (ADRs 30, 31, 35): ids, ready shapes, templates, and what
// `add` adds and where.

import type { AddedBalcony } from "./balcony.d.ts";

export type * from "./balcony.d.ts";

/** An element's permanent id. */
export type Id = number;

/** A ready roof (ADR 35), by its German name. */
export type ReadyRoof =
  | "satteldach"
  | "pultdach"
  | "flachdach"
  | "walmdach"
  | "zeltdach"
  | "mansarddach"
  | "mansardwalmdach"
  | "tonnendach"
  | "versetztesPultdach"
  | "sheddach"
  | "schmetterlingsdach"
  | "schleppdach"
  | "flachdachMitAttika"
  | "krueppelwalmdach";

/** What a part stands on: the ground, a level this far above it, or a roof face of another
 * part of its building. */
export type Standing = "ground" | { readonly height: number } | { readonly face: Id };

/** A ready dormer (ADR 35), by its German name. */
export type ReadyDormer =
  | "schleppgaube"
  | "satteldachgaube"
  | "walmgaube"
  | "flachdachgaube"
  | "zwerchhaus";

/** A template (ADR 35): a starting scene's building at its own size, placed by `placeTemplate`.
 * - `detachedHouse`: a Satteldach over 10 m by 8 m, its eaves 3 m high, at 35°.
 * - `bungalow`: a Flachdach over 12 m by 10 m, 3 m high.
 * - `hipRoofHouse`: a Walmdach over 11 m by 9 m, its eaves 5.5 m high, at 25°.
 * - `lHouse`: one building of two parts over 12 m by 12 m: a gabled house over the north two
 *   thirds, its eaves 5.5 m high, at 35°, and a lower wing south of its east half.
 * - `terraceEnd`: a Satteldach over 6 m by 10 m, its eaves 6 m high, at 40°. */
export type Template = "detachedHouse" | "bungalow" | "hipRoofHouse" | "lHouse" | "terraceEnd";

/** What an opening is (ADR 35): a French window is a window from the floor up; a front door and
 * a garage door stand on the ground. */
export type OpeningKind = "window" | "frenchWindow" | "frontDoor" | "garageDoor";

/** Where a ray struck a building's wall, as `pick` answers it: what is added from the menu goes
 * there. */
export interface WallSpot {
  readonly part: Id;
  /** The wall-line edge the wall stands over. */
  readonly wall: Id;
  /** Metres from the edge's start, as a wall item's offset. */
  readonly along: number;
  /** Metres above the wall's foot there: above what its part stands on. */
  readonly height: number;
}

/** What `add` adds: an opening or a balcony. */
export type AddedObject = AddedOpening | AddedBalcony;

/** An opening `add` adds. A size left out is its kind's usual one: a window 1.2 m by 1.4 m over a
 * sill of 0.9 m, a French window 1.8 m by 2.2 m, a front door 1 m by 2.1 m, a garage door 2.5 m by
 * 2.1 m, each of the three on the floor. */
export interface AddedOpening {
  readonly kind: "opening";
  readonly opening: OpeningKind;
  /** Metres along its wall. */
  readonly width?: number;
  readonly height?: number;
  /** Metres from the wall's foot under it, at its highest, to its lower side; a door's is 0. */
  readonly sill?: number;
}

/** Where `add` adds it. */
export type AddedPlace =
  /** The first free place on a wall of a building or a part, its walls taken in their order:
   * half a metre off a corner, 20 cm from the next item. None with room is refused (`no_room`). */
  | { readonly on: Id }
  /** On the wall over `edge` of `part`, its near end `offset` metres from the edge's start. */
  | { readonly part: Id; readonly edge: Id; readonly offset: number }
  /** At a wall spot: its middle there along the wall, kept between the wall's ends; a window's
   * middle at the spot's height too, or at its sill where the wall does not take it there. It is
   * never moved elsewhere to fit. */
  | { readonly spot: WallSpot };

/** What a part of an item is drawn as (ADR 35 *Look*): the engine names it, the host has the
 * material. `frame`: clay bars, sills and canopies. `glass`: a pane. `leaf`: a door's leaf. */
export type Finish = "frame" | "glass" | "leaf";
