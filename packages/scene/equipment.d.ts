// Equipment objects (ADR 34, 35): what `add` adds of one and what the engine reads of it, as
// `crates/scene` gives them.

import type { Id } from "./names.d.ts";

/** What kind of equipment an object is: a meter is what measures the grid connection; `grid` is
 * the grid connection itself, the grid object (#983). */
export type EquipmentKind = "inverter" | "battery" | "meter" | "wallbox" | "grid";

/** The kinds that name a device: all but the grid object. */
export type DeviceEquipmentKind = Exclude<EquipmentKind, "grid">;

/** An equipment object `add` adds for a device the engine does not check, at its kind's usual
 * size, never resized, wide along its wall, high and deep: an inverter 0.5 m by 0.7 m by 0.2 m,
 * a battery 0.6 m by 1 m by 0.25 m, a meter 0.3 m by 0.45 m by 0.15 m, a wallbox 0.3 m by 0.4 m
 * by 0.15 m. On a wall it hangs with its middle 1.5 m above the wall's foot, at most half its
 * part's eave, its back 10 cm out of the wall; it is judged alone, so an opening or another
 * object sharing its wall refuses neither. A second of one kind for one device, on a wall or the
 * ground, is refused (`device_placed`, naming the one that stands); past its wall's ends
 * (`past_wall_end`). A hybrid inverter's device takes an inverter and a battery. At a `ground` or
 * `near` place it stands on the ground, unturned, its middle there; one at a ground spot inside a
 * part's wall line is refused (`inside_building`), as is a move or a turn that takes it
 * there, naming it. */
export interface AddedEquipment {
  readonly kind: "equipment";
  /** Never `grid`: the engine has the grid object, and refuses one added (`wrong_kind`). */
  readonly equipment: DeviceEquipmentKind;
  /** The plant's device it stands for. */
  readonly device: number;
}

/** What the engine reads of an equipment object on a wall. Its mesh is under its id. */
export interface EquipmentValues {
  readonly kind: "equipment";
  readonly equipment: DeviceEquipmentKind;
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
 * under its id.
 *
 * The grid object (#983) is one: `grid`, naming no device, 0.5 m by 1.1 m by 0.3 m, its id always
 * 0. A scene with a building has exactly one, none without. Until moved or turned the engine
 * stands it on the free ground nearest its first building's first part and stores nothing; moved
 * or turned, it is stored. `delete` refuses it (`grid_stays`); it goes with the last part. */
export interface GroundEquipmentValues {
  readonly kind: "groundEquipment";
  readonly equipment: EquipmentKind;
  /** None for the grid object. */
  readonly device?: number;
  readonly middle: readonly [x: number, z: number];
  readonly rotation: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly along: readonly [x: number, z: number];
  /** Its label's anchor: over its middle, 1 m above its top. */
  readonly label: readonly [x: number, y: number, z: number];
  /** It stands inside a building's outline, as a building moved onto it leaves it: derived on
   * read, and Save goes on (#982). */
  readonly needsNewPlace: boolean;
}
