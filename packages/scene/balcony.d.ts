// Balconies (ADR 35): what `add` adds of one, the handles Resize sizes it by and what the engine
// reads of it, as `crates/scene` gives them.

import type { Id } from "./names.d.ts";

/** A balcony `add` adds: a slab out from a wall, 20 cm thick under its floor, its railing on its
 * three free sides. A size left out is the usual one: 3 m wide, 1.2 m deep, its floor 2.8 m up,
 * its railing 1 m. In the first free place or at a wall spot a floor left out is lowered, to the
 * decimetre, until the railing stays under the wall's top edge, never under 20 cm, unless the
 * lowered slab would cross an opening the usual one clears. Refused without a positive width, depth or floor, or with a railing under 0
 * (`invalid_number`); past its wall's ends (`past_wall_end`); its floor above its wall's top edge
 * (`above_wall_top`); on an open part (`open_part`); its slab crossing an opening
 * (`overlapping_opening`); or between slab underside and railing top overlapping another balcony
 * (`overlapping_balcony`). An opening crossing a balcony's slab is refused `overlapping_balcony`.
 * At a wall spot it takes only the place along the wall: its floor stays. */
export interface AddedBalcony {
  readonly kind: "balcony";
  /** Metres along its wall. */
  readonly width?: number;
  /** Metres from the wall's foot under it, at its highest, to its floor. */
  readonly floor?: number;
  /** Metres out from the wall. */
  readonly depth?: number;
  /** Metres its railing stands above its floor; 0 for none. */
  readonly railing?: number;
}

/** A balcony's own Resize handles, beside `width`; each refused on an opening (`wrong_kind`), as
 * an opening's `height` and `sill` are on a balcony. Dragged, its floor stays up its wall and
 * under its top edge, and its depth no less than 0.4 m. */
export type BalconyHandle =
  | {
      /** Metres out from its wall: the handle a box's and a hedge's depth take too. */
      readonly handle: "depth";
      readonly value: number;
    }
  | {
      /** Metres its railing stands above its floor. */
      readonly handle: "railing";
      readonly value: number;
    }
  | {
      /** Metres from its wall's foot to its floor: it goes up or down its wall as it is. */
      readonly handle: "floor";
      readonly value: number;
    };

/** What the engine reads of a balcony: a wall item with a size. Its mesh is under its id. */
export interface BalconyValues {
  readonly kind: "balcony";
  readonly part: Id;
  readonly edge: Id;
  readonly offset: number;
  readonly width: number;
  readonly floor: number;
  readonly depth: number;
  readonly railing: number;
  /** Its floor's corner on the wall at the edge's start side; none where its wall is gone. */
  readonly at?: readonly [x: number, y: number, z: number];
  /** The level directions its wall runs and out of it, one long; none where its wall is gone. */
  readonly along?: readonly [x: number, z: number];
  readonly out?: readonly [x: number, z: number];
  readonly needsNewPlace: boolean;
}
