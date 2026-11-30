// The inspector's lists (ADR 31 *Lists*, #941): each level's objects of the kinds it owns, from the
// engine's `elements`, numbered in id order within their kind; a building with a name is called by
// it (#944).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Element, Id, ObstacleKind, OpeningKind } from "@sunreye/scene";
import { isOnGround, type GROUND, type Kind, type Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";
import { isRoofKind, ROOF_KIND_LIST, type RoofKind } from "./roof-kinds.ts";
import { Devices, type DeviceReach, type DevicesShown } from "./devices.ts";
import { equipped, EQUIPPED, type Equipped, type PlantDevice } from "./equipment-rows.ts";
import { Stringing, type Strings } from "./stringing.ts";
import type { Level } from "./surfaces.ts";

export { typesOf, type Inverter, type Wiring } from "./strings.ts";

export type { DevicesShown } from "./devices.ts";

/** What a row calls its object: a building with no part is a drawing, a part on a roof face a
 * dormer, an opening, a roof item and an obstacle what it is. */
export type RowName =
  | "building"
  | "drawing"
  | "part"
  | "dormer"
  | "face"
  | "moduleField"
  | "moduleType"
  | OpeningKind
  | RoofKind
  | ObstacleKind
  | Exclude<(typeof GROUND)[number], "obstacle">
  | "balcony"
  | Equipped;

/** The kinds a level lists under a building. */
export type Under = "part" | "face" | "opening" | "balcony" | RoofKind | "moduleField";

/** What a filter lets pick of each kind listed: a roof chimney and window are roof items. */
const PICKED = {
  part: "part",
  face: "face",
  opening: "opening",
  balcony: "balcony",
  roofChimney: "roofItem",
  roofWindow: "roofItem",
  existingPv: "existingPv",
  moduleField: "moduleField",
} as const satisfies Record<Under, Kind>;

type Planted = { readonly plant?: readonly PlantDevice[] | undefined };

export interface Row {
  readonly id: Id;
  readonly kind: "building" | (typeof GROUND)[number] | Under | "moduleType" | Equipped;
  readonly name: RowName;
  /** Its place among the rows of its name: among its building's for a part or face. */
  readonly number: number;
  /** 1 for what is listed under its building; what stands on the ground is under none. */
  readonly depth: 0 | 1;
  /** The filter in force picks it: a click on it selects it. */
  readonly pickable: boolean;
  /** A building's name, which it is called by in place of its number. */
  readonly label?: string;
}

/** What each level lists under each building, kind by kind: none lists nothing, not even its
 * buildings. Surroundings lists no building, only what stands on the ground. */
const UNDER: Partial<Record<Level, readonly Under[]>> = {
  buildings: ["part", "opening", "balcony"],
  modules: ["face", ...ROOF_KIND_LIST, "moduleField"],
  surroundings: [],
  equipment: [],
};

/** What stands on the ground in `elements`, each numbered among its kind's: an obstacle by
 * which it is. */
function grounded(elements: readonly Element[], pickable: readonly Kind[]): readonly Row[] {
  const next = counter();

  return elements.flatMap(({ id, kind, obstacle }): Row[] => {
    if (!isOnGround(kind)) return [];

    const name = kind === "obstacle" ? obstacle : kind;

    return name === undefined
      ? []
      : [{ id, kind, name, number: next(name), depth: 0, pickable: pickable.includes(kind) }];
  });
}

/** The document's module types, each by its datasheet's name: none is picked in the scene. */
function typed(elements: readonly Element[]): readonly Row[] {
  const next = counter();

  return elements.flatMap(({ id, kind, name }): Row[] =>
    kind === "moduleType"
      ? [
          {
            id,
            kind,
            name: kind,
            number: next(kind),
            depth: 0,
            pickable: false,
            ...(name !== undefined && { label: name }),
          },
        ]
      : [],
  );
}

/** Counts rows by name, each from 1. */
function counter(): (name: RowName) => number {
  const counts = new Map<RowName, number>();

  return (name) => {
    const number = (counts.get(name) ?? 0) + 1;

    counts.set(name, number);

    return number;
  };
}

const nameOf = ({ kind, standing, opening }: Element): RowName => {
  if (kind === "face" || kind === "balcony" || kind === "moduleField") return kind;

  if (kind === "opening") return opening ?? "window";

  if (isRoofKind(kind)) return kind;

  return standing instanceof Object && "face" in standing ? "dormer" : "part";
};

/** The rows of `under` kind of `building`, each numbered among its building's. */
function rowsUnder(
  building: Id,
  under: Under,
  elements: readonly Element[],
  pickable: readonly Kind[],
): Row[] {
  const next = counter();

  return elements.flatMap((element): Row[] =>
    element.kind === under && element.building === building
      ? [
          {
            id: element.id,
            kind: under,
            name: nameOf(element),
            number: next(nameOf(element)),
            depth: 1,
            pickable: pickable.includes(PICKED[under]),
          },
        ]
      : [],
  );
}

/** What the inspector drilled into `level` lists of `elements`, sorted by id, where the filter
 * in force picks `pickable`. */
function rowsOf(
  level: Level | undefined,
  elements: readonly Element[],
  pickable: readonly Kind[],
  plant: readonly PlantDevice[],
): readonly Row[] {
  const under = level === undefined ? undefined : UNDER[level];

  if (under === undefined) return [];

  if (level === "surroundings") return grounded(elements, pickable);

  if (level === "equipment") return equipped(elements, pickable, plant, counter());

  const types = level === "modules" ? typed(elements) : [];

  return [...builtOf(under, elements, pickable), ...types];
}

/** Each building in `elements` with its rows of `under` kinds under it. */
function builtOf(
  under: readonly Under[],
  elements: readonly Element[],
  pickable: readonly Kind[],
): readonly Row[] {
  const next = counter();

  const parted = new Set(
    elements.flatMap(({ kind, building }) => (kind === "part" ? [building] : [])),
  );

  return elements.flatMap(({ id, kind, name: label }): Row[] => {
    if (kind !== "building") return [];

    const name = parted.has(id) ? "building" : "drawing";
    const rows = under.flatMap((each) => rowsUnder(id, each, elements, pickable));

    // A level of faces leaves out a building without any.
    if (under.includes("face") && rows.length === 0) return [];

    return [
      {
        id,
        kind,
        name,
        number: next(name),
        depth: 0,
        pickable: pickable.includes("building"),
        ...(label !== undefined && { label }),
      },
      ...rows,
    ];
  });
}

const NONE: readonly Row[] = [];

/** The kinds a row selects as themselves. */
const LISTED = new Set<string>([
  "building",
  "part",
  "face",
  "opening",
  "balcony",
  "obstacle",
  "groundSurface",
  "carPlace",
  "fence",
  "moduleField",
  ...EQUIPPED,
]);

const isListed = (kind: string): kind is Kind => LISTED.has(kind);

/** What a row of an element of `kind` selects it as; none for a kind no row lists. */
function pickedAs(kind: Element["kind"] | undefined): Kind | undefined {
  if (isRoofKind(kind)) return PICKED[kind];

  return kind !== undefined && isListed(kind) ? kind : undefined;
}

/** The rows shown, made again only once the level, the filter or the scene's elements changed,
 * never while a drag runs, and the selection a row clicked makes. */
export class Listing {
  readonly #picks: Picks;
  readonly #running: () => boolean;
  #rows = NONE;
  #of: readonly unknown[] = [];
  /** The Strings level's list, and the string it has picked. */
  readonly stringing: Stringing;
  readonly #devices: Devices;
  readonly #plant: readonly PlantDevice[];

  /** `running` holds while a drag runs: its previews keep the lists as they were. `plant` names
   * the equipment objects' devices. */
  constructor(picks: Picks, running: () => boolean, strings: Strings & DeviceReach & Planted) {
    this.#picks = picks;
    this.#plant = strings.plant ?? [];
    this.#running = running;
    this.stringing = new Stringing(picks, running, strings);
    this.#devices = new Devices(strings, picks, running);
  }

  /** The optimizer types, the library's others on the Modules `level`, and the modules under an
   * optimizer, the one module or optimizer selected's. */
  devices(level: Level | undefined): DevicesShown {
    return this.#devices.shown(level === "modules");
  }

  rows(level: Level | undefined): readonly Row[] {
    // The root and a level without kinds read no list.
    if (level === undefined || UNDER[level] === undefined) return NONE;

    // A drag's previews would read the list again at every one; its end does.
    if (this.#running() && level === this.#of[0]) return this.#rows;

    const { elements } = this.#picks.known;
    const { pickable } = this.#picks.filter;
    const of = [level, elements, pickable];

    if (of.some((each, at) => each !== this.#of[at])) {
      this.#of = of;
      this.#rows = rowsOf(level, elements, pickable, this.#plant);
    }

    return this.#rows;
  }

  /** Selects the object of a row clicked, where the filter picks it; answers what it selected. */
  select(id: Id): Picked | undefined {
    const kind = pickedAs(this.#picks.known.elementOf(id)?.kind);

    if (kind === undefined || !this.#picks.filter.pickable.includes(kind)) return undefined;

    this.#picks.take([{ id, kind }]);

    return { id, kind };
  }
}
