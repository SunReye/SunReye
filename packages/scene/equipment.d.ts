// Equipment objects (ADR 34, 35): what `add` adds of one and what the engine reads of it, as
// `crates/scene` gives them.

import type { Id } from "./names.d.ts";

/** What kind of equipment an object is. */
export type EquipmentKind = "inverter";

/** An equipment object `add` adds for a device the engine does not check, at its kind's usual
 * size, never resized: an inverter 0.5 m wide, 0.7 m high and 0.2 m deep. On a wall it hangs
 * with its middle 1.5 m above the wall's foot, at most half its part's eave, its back 10 cm out
 * of the wall; it is judged alone, so an opening or another object sharing its wall refuses
 * neither. A second of one kind for one device, on a wall or the ground, is refused
 * (`device_placed`, naming the one that stands); past its wall's ends (`past_wall_end`). At a
 * `ground` or `near` place it stands on the ground, unturned, its middle there; one at a ground
 * spot inside a closed part's wall line is refused (`inside_building`), as is a move or a turn
 * that takes it there, naming it. */
export interface AddedEquipment {
  readonly kind: "equipment";
  readonly equipment: EquipmentKind;
  /** The plant's device it stands for. */
  readonly device: number;
}

/** What the engine reads of an equipment object on a wall. Its mesh is under its id. */
export interface EquipmentValues {
  readonly kind: "equipment";
  readonly equipment: EquipmentKind;
  readonly device: number;
  readonly part: Id;
  readonly edge: Id;
  readonly offset: number;
  readonly width: number;
  readonly height: number;
  /** Metres out of its wall, 10 cm off it. */
  readonly depth: number;
  /** Its back's lower corner at the edge's start side; none where its wall is gone. */
  readonly at?: readonly [x: number, y: number, z: number];
  /** The level directions its wall runs and out of it, one long; none where its wall is gone. */
  readonly along?: readonly [x: number, z: number];
  readonly out?: readonly [x: number, z: number];
  /** Its label's anchor: over its middle, 1 m above its building's highest point. */
  readonly label?: readonly [x: number, y: number, z: number];
  readonly needsNewPlace: boolean;
}

/** What the engine reads of an equipment object on the ground: its middle and its turn, degrees
 * clockwise from +x seen from above. Its width runs `along`, its depth square to it. Its mesh is
 * under its id. */
export interface GroundEquipmentValues {
  readonly kind: "groundEquipment";
  readonly equipment: EquipmentKind;
  readonly device: number;
  readonly middle: readonly [x: number, z: number];
  readonly rotation: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly along: readonly [x: number, z: number];
  /** Its label's anchor: over its middle, 1 m above its top. */
  readonly label: readonly [x: number, y: number, z: number];
}
