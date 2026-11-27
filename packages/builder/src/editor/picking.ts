// What picking shows (ADR 31, #923): the part of the view state the controller's picking makes.
import type { Engine, Id, Notice, WallSpot } from "@sunreye/scene";
import type { Menu } from "./menu.ts";

/** The meshes outlined over the model, by element id. */
export interface Outline {
  readonly selected: readonly Id[];
  /** Faintly, under a mouse or pen. */
  readonly hovered: readonly Id[];
}

/** What picking shows. */
export interface Picking {
  /** The name of the filter in force. */
  readonly filter: string;
  readonly selection: readonly Id[];
  readonly outline: Outline;
  readonly menu?: Menu;
  /** Where the last right click struck a wall, until an edit, an undo or another pick. */
  readonly wallSpot?: WallSpot;
  /** What Properties asked the inspector to show. */
  readonly properties?: readonly Id[];
  /** Why the last step was refused, until the next. */
  readonly refused?: Notice;
  /** The meshes the refusal's ids are drawn with, drawn red. */
  readonly red: readonly Id[];
  /** The last step's warnings. */
  readonly warnings: readonly Notice[];
}

/** What picking asks of the engine. */
export type Engines = Pick<Engine, "pick" | "read">;
