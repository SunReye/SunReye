// What picking shows (ADR 31, #923): the part of the view state the controller's picking makes.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type {
  Derived,
  Element,
  Engine,
  FaceSpot,
  Hit,
  Id,
  Notice,
  Reading,
  WallSpot,
} from "@sunreye/scene";
import type { Kind, Mode, Picked } from "./filter.ts";
import type { Menu, Why } from "./menu.ts";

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
  /** The building it is, or a part's building: the one whose name it shows. */
  readonly building?: Id;
  /** That building's name, where it has one. */
  readonly name?: string;
}

export interface Picking {
  readonly filter: string;
  readonly selection: readonly Id[];
  readonly outline: Outline;
  /** The selection with its values: the inspector drills to it. */
  readonly inspected: readonly Inspected[];
  readonly menu?: Menu;
  /** The filter's modes the selection cannot take, each with why, as the menu says it. */
  readonly unavailable: Readonly<Partial<Record<Mode, Why>>>;
  /** Where the last right click struck a wall, until an edit, an undo or another pick. */
  readonly wallSpot?: WallSpot;
  /** Where it struck a roof face, as long. */
  readonly faceSpot?: FaceSpot;
  /** What Properties asked the inspector to show. */
  readonly properties?: readonly Id[];
  /** Why the last step was refused, until the next. */
  readonly refused?: Notice;
  /** The meshes the refusal's ids are drawn with, drawn red. */
  readonly red: readonly Id[];
  readonly warnings: readonly Notice[];
}

export type Engines = Pick<Engine, "pick" | "read" | "elements">;

/** What `reading` of `ids` outlines, in order: its meshes, and the modules `ids` name or whose
 * field they name, which have none of their own and are outlined round their panels. A module's
 * reading carries its field's other modules (#966). */
export function outlinedIn(reading: Reading | undefined, ids: readonly Id[]): readonly Id[] {
  if (reading === undefined) return [];

  const modules = [...reading.derived].flatMap(([id, value]) =>
    value.kind === "module" && (ids.includes(id) || ids.includes(value.field)) ? [id] : [],
  );

  return [...reading.meshes.keys(), ...modules].toSorted((a, b) => a - b);
}

/** `selection` with the values `reading` holds for it, and a building's or part's building and
 * its name, from the elements `elementOf` gives. */
export const inspectedOf = (
  selection: readonly Picked[],
  reading: Reading | undefined,
  elementOf: (id: Id) => Element | undefined,
): readonly Inspected[] =>
  selection.map(({ id, kind }) => {
    const values = reading?.derived.get(id);
    const building = kind === "building" || kind === "part" ? elementOf(id)?.building : undefined;
    const name = building === undefined ? undefined : elementOf(building)?.name;

    return {
      id,
      kind,
      ...(values !== undefined && { values }),
      ...(building !== undefined && { building }),
      ...(name !== undefined && { name }),
    };
  });

/** The spot a right click that struck `hit` keeps: a wall's, or a roof face's, its centre where
 * the click struck it. */
export function spotsOf(hit: Hit | undefined): Pick<Picking, "wallSpot" | "faceSpot"> {
  if (hit?.wallSpot !== undefined) return { wallSpot: hit.wallSpot };

  if (hit?.kind !== "face") return {};

  return { faceSpot: { part: hit.part, face: hit.id, centre: [hit.at[0], hit.at[2]] } };
}

/** `reading` with what `engine` reads of the ids `of` names in its values, none twice. */
function withRead(
  engine: Pick<Engine, "read">,
  reading: Reading,
  of: (value: Derived) => Id | undefined,
): Reading {
  const named = [...reading.derived.values()].flatMap((value) => {
    const id = of(value);

    return id === undefined || reading.derived.has(id) ? [] : [id];
  });

  if (named.length === 0) return reading;

  const read = engine.read([...new Set(named)]);

  return "refused" in read
    ? reading
    : { meshes: reading.meshes, derived: new Map([...reading.derived, ...read.derived]) };
}

/** `reading` with the strings its modules are wired into, as `engine` reads them (#961), and the
 * micro-inverters they are under with their AC circuits (#972): a module's label names its
 * string or circuit and its place in the wiring order. */
function withStrings(engine: Pick<Engine, "read">, reading: Reading): Reading {
  const strung = withRead(engine, reading, (value) =>
    value.kind === "module" ? (value.string ?? value.microInverter) : undefined,
  );

  return withRead(engine, strung, (value) =>
    value.kind === "microInverter" ? value.acCircuit : undefined,
  );
}

/** What `engine` reads of `ids` and of their modules' strings; none for none, or refused. */
export function readOf(engine: Pick<Engine, "read">, ids: readonly Id[]): Reading | undefined {
  if (ids.length === 0) return undefined;

  const reading = engine.read(ids);

  return "refused" in reading ? undefined : withStrings(engine, reading);
}
