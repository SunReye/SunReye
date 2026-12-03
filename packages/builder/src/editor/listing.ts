// The inspector's lists (ADR 31 *Lists*, #941): each level's objects of the kinds it owns, from the
// engine's `elements`, numbered in id order within their kind; a building with a name is called by
// it (#944).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Element, Engine, EquipmentKind, Id, ObstacleKind, OpeningKind } from "@sunreye/scene";
import { builtOf, PICKED, type Fact, type Wall } from "./building-rows.ts";
import { EQUIPMENT_KINDS, type GROUND, type Kind, type Picked } from "./filter.ts";
import type { Picks } from "./picks.ts";
import { isRoofKind, ROOF_KIND_LIST, type RoofKind } from "./roof-kinds.ts";
import { Devices, type DeviceReach, type DevicesShown } from "./devices.ts";
import { counter, grounded, typed } from "./plain-rows.ts";
import { equipped, type PlantDevice } from "./equipment-rows.ts";
import { Stringing, type Strings } from "./stringing.ts";
import type { Level } from "./surfaces.ts";

export type { Learned, Strings } from "./stringing.ts";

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
  | Exclude<(typeof GROUND)[number], "obstacle" | "groundRackField">
  | "balcony"
  | EquipmentKind;

/** The kinds a level lists under a building. */
export type Under = "part" | "face" | "opening" | "balcony" | RoofKind | "moduleField";

export type Planted = { readonly plant?: readonly PlantDevice[] | undefined };

/** What a row's facts are read from. */
export type Reads = { readonly engine: Pick<Engine, "read"> };

export interface Row {
  readonly id: Id;
  readonly kind: "building" | (typeof GROUND)[number] | Under | "moduleType" | EquipmentKind;
  readonly name: RowName;
  /** Its place among the rows of its name: among its building's for a part or face. */
  readonly number: number;
  /** 1 for what is listed under its building; what stands on the ground is under none. */
  readonly depth: 0 | 1;
  /** The filter in force picks it: a click on it selects it. */
  readonly pickable: boolean;
  /** A building's name, which it is called by in place of its number. */
  readonly label?: string;
  /** One fact in place of a chevron: a building's footprint, an opening's size, a module field's
   * count. */
  readonly fact?: Fact;
  /** An opening's: the wall it stands on. */
  readonly wall?: Wall;
  /** A building's: its one part, which it is shown as. */
  readonly part?: Id;
  /** An equipment object's: it needs a new place. */
  readonly needsNewPlace?: true;
  /** An equipment object's: its device is no longer the host's. It stays in the document. */
  readonly deviceGone?: true;
}

/** What each level lists under each building, kind by kind: none lists nothing, not even its
 * buildings. Surroundings lists no building, only what stands on the ground. */
const UNDER: Partial<Record<Level, readonly Under[]>> = {
  buildings: ["part", "face", "opening", "balcony", "roofWindow"],
  modules: ["face", ...ROOF_KIND_LIST.filter((kind) => kind !== "roofWindow"), "moduleField"],
  surroundings: [],
  equipment: [],
  ertrag: [],
};

/** What the inspector drilled into `level` lists of `elements`, sorted by id, where the filter
 * in force picks `pickable`. */
function rowsOf(
  level: Level | undefined,
  elements: readonly Element[],
  pickable: readonly Kind[],
  reads: Reads & Planted,
  unwell: Picks["known"]["unwell"],
): readonly Row[] {
  const under = level === undefined ? undefined : UNDER[level];

  if (under === undefined) return [];

  if (level === "surroundings") return grounded(elements, pickable);

  if (level === "equipment")
    return equipped(elements, pickable, reads.plant ?? [], unwell, counter());

  const types = level === "modules" ? typed(elements) : [];

  const engine = level === "buildings" ? reads.engine : undefined;

  return [...builtOf(under, elements, pickable, engine), ...types];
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
  "string",
  "acCircuit",
  ...EQUIPMENT_KINDS,
]);

const isListed = (kind: string): kind is Kind => LISTED.has(kind);

/** What a row of `element` selects it as; none for a kind no row lists. A rack field of no part
 * stands on the ground (#990). */
function pickedAs(element: Element | undefined): Kind | undefined {
  const kind = element?.kind;

  if (kind === "rackField" && element?.part === undefined) return "groundRackField";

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
  readonly #reads: Reads & Planted;

  /** `running` holds while a drag runs: its previews keep the lists as they were. `plant` names
   * the equipment objects' devices. */
  constructor(
    picks: Picks,
    running: () => boolean,
    strings: Strings & DeviceReach & Planted & Reads,
  ) {
    this.#picks = picks;
    this.#reads = strings;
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
      this.#rows = rowsOf(level, elements, pickable, this.#reads, this.#picks.known.unwell);
    }

    return this.#rows;
  }

  /** Back from a page: nothing selected, no string picked. */
  back(): void {
    this.#picks.take([]);
    this.stringing.release();
  }

  /** Outlines the object of the row `id` a pointer is over, or none. */
  over(id?: Id): void {
    const kind = id === undefined ? undefined : pickedAs(this.#picks.known.elementOf(id));

    this.#picks.hovering(id === undefined || kind === undefined ? undefined : { id, kind });
  }

  /** Selects the object of a row clicked, where the filter picks it; answers what it selected. A
   * building of one part is its part. */
  select(clicked: Id): Picked | undefined {
    const id = this.#rows.find((row) => row.id === clicked)?.part ?? clicked;
    const kind = pickedAs(this.#picks.known.elementOf(id));

    if (kind === undefined || !this.#picks.filter.pickable.includes(kind)) return undefined;

    this.#picks.take([{ id, kind }]);

    return { id, kind };
  }
}
