// What the engine's operations name (ADRs 30, 31, 35): ids, ready shapes, templates, and what
// `add` adds and where.

import type { AddedBalcony } from "./balcony.d.ts";
import type { AddedEquipment } from "./equipment.d.ts";
import type { AddedCarPlace, AddedFence, AddedGroundSurface } from "./ground.d.ts";
import type { AddedObstacle } from "./obstacle.d.ts";
import type {
  AddedChimney,
  AddedExistingPv,
  AddedRackField,
  AddedRoofWindow,
} from "./roof-item.d.ts";

export type * from "./balcony.d.ts";

export type * from "./equipment.d.ts";

export type * from "./obstacle.d.ts";

export type * from "./roof-item.d.ts";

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

/** Where a right click struck a roof face (GLOSSARY *Face spot*): the hit's part, its face and
 * the place struck, x and z. A roof item added from the menu has its centre there. */
export interface FaceSpot {
  readonly part: Id;
  readonly face: Id;
  readonly centre: readonly [number, number];
}

/** What `add` adds: an opening, a balcony or an equipment object, a roof chimney, or an obstacle on the ground only. */
export type AddedObject =
  | AddedOpening
  | AddedBalcony
  | AddedEquipment
  | AddedChimney
  | AddedRoofWindow
  | AddedExistingPv
  | AddedRackField
  | { readonly kind: "obstacle"; readonly obstacle: AddedObstacle }
  | AddedGroundSurface
  | AddedCarPlace
  | AddedFence;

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
   * half a metre off a corner, 20 cm from the next item. For a roof item, `on` is a roof face:
   * the free place nearest its middle, 20 cm from the face's other roof items and off the parts
   * standing on it. None with room is refused (`no_room`). */
  | { readonly on: Id }
  /** On the wall over `edge` of `part`, its near end `offset` metres from the edge's start. */
  | { readonly part: Id; readonly edge: Id; readonly offset: number }
  /** At a wall spot: its middle there along the wall, kept between the wall's ends; a window's
   * middle at the spot's height too, or at its sill where the wall does not take it there. It is
   * never moved elsewhere to fit. */
  | { readonly spot: WallSpot }
  /** A roof item on a roof face, its centre there, never anywhere else: as at a face spot. */
  | FaceSpot
  /** On the ground, its middle at x and z exactly, as at a ground spot. Only what stands on the
   * ground; anything else there, and that anywhere else, is refused (`wrong_kind`). */
  | { readonly ground: readonly [number, number] }
  /** On the ground, its middle at the free ground nearest x and z: 20 cm clear of every building,
   * and of what stands for what stands, of what lies flat for what lies flat, as each is drawn
   * seen from above; x and z themselves where they are free. From a list, under the screen's
   * middle. Only what stands on the ground. */
  | { readonly near: readonly [number, number] };

/** What a part of an item is drawn as (ADR 35 *Look*): the engine names it, the host has the
 * material. `frame`: off-white clay, an opening's bars, sills and canopies, a box, a pole.
 * `glass`: a pane. `lit`: a pane lit from inside, glass by day that glows as the night comes on.
 * `leaf`: a door's leaf. `crown`: a tree's crown and a hedge, clay with a breath of green. `trunk`:
 * clay with a breath of wood. `module`: existing PV's dark field. A ground surface's finish names
 * its own flat grey, each a step apart from the studio floor and the others; `parking` is a car
 * place's. */
export type Finish =
  | "frame"
  | "glass"
  | "lit"
  | "leaf"
  | "crown"
  | "trunk"
  | "module"
  | "lawn"
  | "paving"
  | "driveway"
  | "gravel"
  | "path"
  | "parking";

/** Resize's handles for what stands on the ground, beside `width` (a box's, along its x) and
 * `height` (any obstacle's). Its corner or centre stays; a size that is no positive number, or a
 * crown that would reach the ground, is refused, dragged too: the last valid size stays. A handle
 * its kind has not is refused (`wrong_kind`). */
export type GroundHandle =
  /** A box's or a hedge's, along its z. A roof chimney's: its upper side goes up the slope. */
  | { readonly handle: "depth"; readonly value: number }
  /** A cylinder's, or a tree's crown's. */
  | { readonly handle: "radius"; readonly value: number }
  /** A hedge's, along its x. A roof window's, up the roof: its upper side goes. */
  | { readonly handle: "length"; readonly value: number };

/** Which way a module lies: portrait with its long side up the slope, landscape across it. */
export type Orientation = "portrait" | "landscape";

/** A side of a balcony's railing, seen from outside: its front out from the wall, its left and
 * its right where the wall runs to the left and to the right. */
export type RailingSide = "front" | "left" | "right";

/** What a module field lies on: a roof face of a part, or one side of a balcony's railing
 * (`balcony`, a wall item of `part`). A build before railing fields refuses a document with one
 * (`malformed_document`); one with roof-face fields only loads unchanged. */
export type Carrier =
  | {
      readonly kind: "roofFace";
      readonly part: Id;
      readonly face: Id;
    }
  | {
      readonly kind: "balconyRailing";
      readonly part: Id;
      readonly balcony: Id;
      readonly side: RailingSide;
    };

/** A ready roof's wall line against another building's wall (ADR 30, #1036): it stands there as a
 * building of its own, keeping its recipe, or joins that building as a part, its sides on that
 * building's walls without an overhang and the building's recipe gone. Never kept. */
export interface Against {
  readonly building: Id;
  readonly join: boolean;
}
