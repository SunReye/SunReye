// The scene's elements as one list (ADR 31), as `crates/scene` lists them.

import type { Id, ObstacleKind, OpeningKind, ReadyRoof, Standing } from "./operation.d.ts";

/** What kind an element is: a building, or what `Derived` names; a `wallItem` is only a place. */
export type ElementKind =
  | "building"
  | "part"
  | "face"
  | "edge"
  | "point"
  | "wallItem"
  | "roofItem"
  | "opening"
  | "roofChimney"
  | "roofWindow"
  | "existingPv"
  | "balcony"
  | "obstacle"
  | "groundSurface"
  | "carPlace"
  | "fence"
  | "moduleType"
  | "optimizerType"
  | "optimizer"
  | "microInverterType"
  | "microInverter"
  | "moduleField"
  | "rackField"
  | "module"
  | "string"
  | "acCircuit"
  | "inverter"
  | "battery"
  | "meter"
  | "wallbox"
  | "grid";

/** One element of the scene: ids and owners, no geometry. */
export interface Element {
  readonly id: Id;
  readonly kind: ElementKind;
  /** The building it is of; a building, and an obstacle, names itself. */
  readonly building: Id;
  /** The part it is of: a roof face's (a fixed one's too), a wall-line edge's (the last part over
   * it, whose wall is drawn under the edge's id, empty where nothing of it shows), its points', an
   * item's. None for a building, a part and a drawing's lines and points. */
  readonly part?: Id;
  /** A part's: what it stands on. */
  readonly standing?: Standing;
  /** An opening's, an obstacle's: which it is. */
  readonly opening?: OpeningKind;
  readonly obstacle?: ObstacleKind;
  /** A building's name, where it has one; a module type's; an optimizer's or micro-inverter's
   * type's, its maker and model; a string's; an AC circuit's. A device, a device type, a string
   * and an AC circuit name themselves as their building. */
  readonly name?: string;
  /** A module's: the field it is in. */
  readonly field?: Id;
  /** A building's: the ready roof its generator makes; none for one no ready roof made, which
   * `reshape` refuses. */
  readonly roof?: ReadyRoof;
  /** A building's: its ridge is turned a quarter (`reshape`'s `turnRidge`). */
  readonly turnedRidge?: boolean;
  /** An equipment object's: the plant's device it stands for. */
  readonly device?: number;
}
