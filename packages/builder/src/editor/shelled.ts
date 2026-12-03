// The shell the surfaces show (#908 *Shell*), and parts of it read for the selection (#957, #960,
// #969): the roof a selected face keeps free, the library's module types the document lacks, and
// the strings one selected module may join.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Datasheet, Derived, Element, Engine, Id, Triangle } from "@sunreye/scene";
import type { PlantDevice } from "./equipment-adding.ts";
import { standOf, type Stand } from "./facts.ts";
import type { Level } from "./levels.ts";
import type { DevicesShown, Learned, Row, Wiring } from "./listing.ts";
import type { Measured, Measuring } from "./measures.ts";
import type { Offers } from "./offers.ts";
import type { Inspected } from "./picking.ts";
import type { Saving, Unkept } from "./session.ts";
import { facesOf, nextOf, type FaceCount, type NextStep } from "./next-step.ts";

export type { FaceCount };

export { Measuring, type Measured } from "./measures.ts";

export interface Shell extends Saving {
  /** The level the inspector is drilled into; none at its root. */
  readonly level?: Level;
  /** An empty scene offers the templates, until one is chosen or a step taken. */
  readonly templates: boolean;
  /** A building stands in the scene: the aerial image under it is for tracing, and is put away. */
  readonly built: boolean;
  /** The add list offers the ready dormers: one sloped roof face is selected. */
  readonly dormers: boolean;
  /** The add list offers the openings: the filter picks them and a wall stands. */
  readonly openings: boolean;
  /** The add list offers the roof items: the filter picks them and a face is selected. */
  readonly roofItems: boolean;
  /** The add list offers the obstacles: the filter picks them. */
  readonly obstacles: boolean;
  /** The equipment objects the add list offers: each device's kinds without one. */
  readonly equipment: Offers["equipment"];
  /** The devices the host hands over, in its order: the inspector names an equipment object's. */
  readonly plant: readonly PlantDevice[];
  /** The objects the level lists; none at the root. */
  readonly listed: readonly Row[];
  /** The library's module types the Modules level offers, but those of the document's names. */
  readonly library: readonly Datasheet[];
  /** The roof the one roof face selected keeps free of modules, shaded; none without one. */
  readonly keptFree?: readonly Triangle[];
  /** The Strings level's inverters, inputs and strings: on it, and where the filter offers Wire. */
  readonly wiring?: Wiring | undefined;
  /** On the Ertrag level, each MPPT input's learned correction now, as the host stores it. */
  readonly learned?: readonly Learned[] | undefined;
  /** The one building or part selected: its lengths and position. */
  readonly measured?: Measured;
  /** The document's module types, by name, for a field's to be chosen. */
  readonly types: Wiring["types"];
  /** The one roof face selected where the filter picks modules: Fill face, and Clear face where
   * it holds modules. */
  readonly fill?: NonNullable<Offers["fill"]>;
  /** The one module selected: its string and those it may join. */
  readonly restring?: Restring;
  /** The one equipment object on a wall selected: its wall and its place along it. */
  readonly stand?: Stand;
  /** The one module field selected: what it lies on, a roof face or a railing side. */
  readonly lies?: FaceCount;
  /** What new modules are laid by: a face's without a field, and Fill face's rules. */
  readonly laying: Offers["laying"];
  /** The roof faces of the modules a refused Save named, each with how many. */
  readonly misplaced?: readonly FaceCount[];
  readonly devices: DevicesShown;
  /** A roof change that would remove modules, waiting for a yes (ADR 35 *The roof chooser*). */
  readonly roofAsked?: Measuring["asked"];
  /** What the one roof face selected offers next, in a chip over the canvas (#1027). */
  readonly next?: NextStep;
}

/** The roof the one roof face `inspected` keeps free; none for anything else. */
function keptOf(
  engine: Pick<Engine, "keptFree">,
  inspected: readonly Inspected[],
): readonly Triangle[] | undefined {
  const [one, ...more] = inspected;

  if (one?.kind !== "face" || more.length > 0) return undefined;

  const kept = engine.keptFree(one.id);

  return "refused" in kept ? undefined : kept;
}

/** What of `library` `listed` names no module type of, the first of each name. */
export const offered = (
  library: readonly Datasheet[],
  listed: readonly Row[],
): readonly Datasheet[] =>
  library.filter(
    ({ name }, at) =>
      library.findIndex((other) => other.name === name) === at &&
      !listed.some((row) => row.kind === "moduleType" && row.label === name),
  );

/** One selected module's string and the strings it may join (ADR 35 *Modules*). */
export interface Restring {
  /** The string it is wired into; none in none. */
  readonly string?: Id;
  /** Its place in that string's wiring order, one-based; none in none. */
  readonly place?: { readonly at: number; readonly of: number };
  /** The strings of no module type or of its, in id order. */
  readonly strings: readonly { readonly id: Id; readonly name: string }[];
}

/** What the one module `inspected` may be wired into, among the strings of `elements`; none
 * for anything else, or for a module under a micro-inverter. */
export function restringOf(
  engine: Pick<Engine, "read">,
  inspected: readonly Inspected[],
  elements: readonly Element[],
): Restring | undefined {
  const [one, ...more] = inspected;

  // A module under a micro-inverter is in no string by design (ADR 34).
  if (one?.values?.kind !== "module" || more.length > 0 || one.values.microInverter !== undefined)
    return undefined;

  const module = one.values;

  const strings = elements.flatMap(({ id, kind }) => (kind === "string" ? [id] : []));
  const reading = engine.read([module.field, ...strings]);

  if ("refused" in reading) return undefined;

  const type = typeOf(reading.derived.get(module.field));

  const joined = joinable(reading.derived, strings, type);
  const place = placeIn(reading.derived, one.id, module.string);

  return {
    strings: joined,
    ...(module.string !== undefined && { string: module.string }),
    ...(place !== undefined && { place }),
  };
}

/** The strings among `strings` a module of `type` may join, in id order. */
const joinable = (
  derived: ReadonlyMap<Id, Derived>,
  strings: readonly Id[],
  type: ReturnType<typeof typeOf>,
): Restring["strings"] =>
  strings.flatMap((id) => {
    const string = derived.get(id);

    return string?.kind === "string" && takes(string.moduleType, type)
      ? [{ id, name: string.name }]
      : [];
  });

/** Module `id`'s place among the modules of `string`, in its wiring order; none in none. */
function placeIn(
  derived: ReadonlyMap<Id, Derived>,
  id: Id,
  string: Id | undefined,
): Restring["place"] | undefined {
  const order = string === undefined ? undefined : stringOf(derived.get(string));
  const at = order?.indexOf(id) ?? -1;

  return order !== undefined && at >= 0 ? { at: at + 1, of: order.length } : undefined;
}

/** The placed modules of a derived string in wiring order. */
const stringOf = (derived: Derived | undefined): readonly Id[] | undefined =>
  derived?.kind === "string" ? derived.modules : undefined;

/** The module type of a module field or a rack field. */
const typeOf = (field: Derived | undefined): Id | undefined =>
  field?.kind === "moduleField" || field?.kind === "rackField" ? field.moduleType : undefined;

/** Whether a string of `own` type takes a module of `type`: a string of no type takes any; one
 * typed or wired takes its own type alone (ADR 35). */
const takes = (own: Id | undefined, type: Id | undefined): boolean =>
  own === undefined || own === type;

/** Where modules lie, as the view names it. */
interface Places {
  readonly misplaced?: readonly FaceCount[];
  readonly lies?: FaceCount;
}

/** Where modules lie that the view names: the roof faces and railing sides of the modules a
 * refused Save named, each with how many, as `misplaced`, and what the one module field
 * `inspected` lies on, as `lies`; each only where there is any. */
function placesOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  unkept: Unkept | undefined,
  inspected: readonly Inspected[],
): Places {
  const [one, ...more] = inspected;
  const field = one?.values?.kind === "moduleField" && more.length === 0 ? one.id : undefined;
  const modules = elements.flatMap(({ id, field: of }) => (of === field ? [id] : []));
  const [lies] = field === undefined ? [] : facesOf(engine, elements, modules);

  return {
    ...(unkept?.modules !== undefined && {
      misplaced: facesOf(engine, elements, heldIn(elements, unkept.modules)),
    }),
    ...(lies !== undefined && { lies }),
  };
}

/** What the shell carries only where it applies: the selection's, the Fill face the add list
 * offers, the numbers measured and the level. */
export function presentOf(
  engine: Pick<Engine, "keptFree" | "read">,
  {
    inspected,
    elements,
    unkept,
  }: {
    readonly inspected: readonly Inspected[];
    readonly elements: readonly Element[];
    readonly unkept: Unkept | undefined;
  },
  {
    fill,
    measured,
    level,
  }: {
    readonly fill: Shell["fill"] | undefined;
    readonly measured: Measured | undefined;
    readonly level: Level | undefined;
  },
): Partial<Shell> {
  const kept = keptOf(engine, inspected);
  const restring = restringOf(engine, inspected, elements);
  const next = nextOf(engine, { inspected, elements }, fill, level);
  const stand = standOf(engine, inspected);

  return {
    ...(fill !== undefined && { fill }),
    ...(restring !== undefined && { restring }),
    ...(stand !== undefined && { stand }),
    ...placesOf(engine, elements, unkept, inspected),
    ...(measured !== undefined && { measured }),
    ...(kept !== undefined && { keptFree: kept }),
    ...(level !== undefined && { level }),
    ...(next !== undefined && { next }),
  };
}

/** `ids` with the modules of the rack fields among them: a Save names a rack field, not its
 * modules, and they are counted where it stands (ADR 35 *Racks*). */
const heldIn = (elements: readonly Element[], ids: readonly Id[]): readonly Id[] => [
  ...ids,
  ...elements.flatMap(({ id, field }) => (field !== undefined && ids.includes(field) ? [id] : [])),
];
