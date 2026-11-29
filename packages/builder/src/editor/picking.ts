// What picking shows (ADR 31, #923): the part of the view state the controller's picking makes.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Engine, Id, Notice, Reading, WallSpot } from "@sunreye/scene";
import type { Kind, Picked } from "./filter.ts";
import type { Menu } from "./menu.ts";

/** The meshes outlined over the model, by element id. */
export interface Outline {
  readonly selected: readonly Id[];
  /** Faintly, under a mouse or pen. */
  readonly hovered: readonly Id[];
}

/** A selected element as the inspector shows it: its exact numbers, where it has any. */
export interface Inspected {
  readonly id: Id;
  readonly kind: Kind;
  /** The engine's values; a building has none of its own. */
  readonly values?: Derived;
  /** A building's name, where it has one. */
  readonly name?: string;
}

export interface Picking {
  readonly filter: string;
  readonly selection: readonly Id[];
  readonly outline: Outline;
  /** The selection with its values: the inspector drills to it. */
  readonly inspected: readonly Inspected[];
  readonly menu?: Menu;
  /** Where the last right click struck a wall, until an edit, an undo or another pick. */
  readonly wallSpot?: WallSpot;
  /** What Properties asked the inspector to show. */
  readonly properties?: readonly Id[];
  /** Why the last step was refused, until the next. */
  readonly refused?: Notice;
  /** The meshes the refusal's ids are drawn with, drawn red. */
  readonly red: readonly Id[];
  readonly warnings: readonly Notice[];
}

export type Engines = Pick<Engine, "pick" | "read" | "elements">;

/** The ids of the meshes `reading` holds, in order. */
export const meshesIn = (reading: Reading | undefined): readonly Id[] =>
  reading === undefined ? [] : [...reading.meshes.keys()].toSorted((a, b) => a - b);

/** `selection` with the values `reading` holds for it, and each building's name as `named`
 * tells it. */
export const inspectedOf = (
  selection: readonly Picked[],
  reading: Reading | undefined,
  named: (id: Id) => string | undefined,
): readonly Inspected[] =>
  selection.map(({ id, kind }) => {
    const values = reading?.derived.get(id);
    const name = kind === "building" ? named(id) : undefined;

    return {
      id,
      kind,
      ...(values !== undefined && { values }),
      ...(name !== undefined && { name }),
    };
  });
