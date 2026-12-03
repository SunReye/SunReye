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
  RailingSide,
  Reading,
  WallSpot,
} from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import type { Kind, Mode, Picked } from "./filter.ts";
import type { Menu, Why } from "./menu.ts";
import type { Roofing } from "./roof-change.ts";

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
  /** A railing: the side of its balcony's, whose values it shows. */
  readonly side?: RailingSide;
  /** The engine's values; a building has none of its own. */
  readonly values?: Derived;
  /** The building it is, or a part's building: the one whose name it shows. */
  readonly building?: Id;
  /** That building's name, where it has one. */
  readonly name?: string;
  /** A building's, or a ground part's building's, roof and ridge: what the chooser shows. */
  readonly roofing?: Roofing;
}

/** What a mouse is over where a click would pick another level's object (ADR 31, *Hover*): its
 * kind and values, for the chip that names it, and where the mouse came onto it. */
export interface Hovered {
  readonly kind: Kind;
  readonly values?: Derived;
  readonly at: Pixel;
}

export interface Picking {
  readonly filter: string;
  readonly selection: readonly Id[];
  readonly outline: Outline;
  /** The selection with its values: the inspector drills to it. */
  readonly inspected: readonly Inspected[];
  readonly menu?: Menu;
  /** Named in a chip: what a click would pick, where it is another level's. */
  readonly hover?: Hovered;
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
  /** The meshes drawn not at all: an equipment object whose device the host no longer hands over. */
  readonly hidden: readonly Id[];
  readonly warnings: readonly Notice[];
}

export type Engines = Pick<Engine, "pick" | "read" | "elements">;

/** What `reading` of `ids` outlines, in order: its meshes, and the modules `ids` name or whose
 * field, string or AC circuit they name, which have none of their own and are outlined round their
 * panels. A module's reading carries its field's other modules (#966). */
export function outlinedIn(reading: Reading | undefined, ids: readonly Id[]): readonly Id[] {
  if (reading === undefined) return [];

  const values = [...reading.derived];

  const circuited = new Set(
    values.flatMap(([id, value]) =>
      value.kind === "acCircuit" && ids.includes(id) ? value.microInverters : [],
    ),
  );

  const modules = values.flatMap(([id, value]) =>
    value.kind === "module" &&
    ([id, value.field, value.string].some((one) => ids.includes(one ?? -1)) ||
      circuited.has(value.microInverter ?? -1))
      ? [id]
      : [],
  );

  return [...reading.meshes.keys(), ...modules].toSorted((a, b) => a - b);
}

/** The building `id` is, or its part's, where it is a building or a part. */
const buildingOf = (
  kind: Kind,
  id: Id,
  elementOf: (id: Id) => Element | undefined,
): Id | undefined => (kind === "building" || kind === "part" ? elementOf(id)?.building : undefined);

/** What the chooser shows of building `owner` for a building, or a part on the ground; none for a
 * part standing on a face, which no roof's generator made. */
function roofingOf(
  kind: Kind,
  id: Id,
  owner: Element | undefined,
  elementOf: (id: Id) => Element | undefined,
): Roofing | undefined {
  const standing = kind === "part" ? elementOf(id)?.standing : "ground";

  if (owner === undefined || standing !== "ground") return undefined;

  return {
    ...(owner.roof !== undefined && { roof: owner.roof }),
    turned: owner.turnedRidge === true,
  };
}

/** `selection` with the values `reading` holds for it, and a building's or part's building and
 * its name, from the elements `elementOf` gives. */
export const inspectedOf = (
  selection: readonly Picked[],
  reading: Reading | undefined,
  elementOf: (id: Id) => Element | undefined,
): readonly Inspected[] =>
  selection.map(({ id, kind, side }) => {
    const values = reading?.derived.get(id);
    const building = buildingOf(kind, id, elementOf);
    const owner = building === undefined ? undefined : elementOf(building);
    const name = owner?.name;
    const roofing = roofingOf(kind, id, owner, elementOf);

    return {
      id,
      kind,
      ...(side !== undefined && { side }),
      ...(values !== undefined && { values }),
      ...(building !== undefined && { building }),
      ...(name !== undefined && { name }),
      ...(roofing !== undefined && { roofing }),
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
  of: (value: Derived) => readonly Id[],
): Reading {
  const named = [...reading.derived.values()]
    .flatMap((value) => of(value))
    .filter((id) => !reading.derived.has(id));

  if (named.length === 0) return reading;

  const read = engine.read([...new Set(named)]);

  return "refused" in read
    ? reading
    : { meshes: reading.meshes, derived: new Map([...reading.derived, ...read.derived]) };
}

/** The ids that make an object's label whole beyond its own: a module's string or micro-inverter
 * (#961, #972), a micro-inverter's circuit, type and modules, an optimizer's type and modules,
 * and a circuit's micro-inverters (#974). */
function related(value: Derived): readonly Id[] {
  if (value.kind === "module") {
    const wired = value.string ?? value.microInverter;

    return wired === undefined ? [] : [wired];
  }

  if (value.kind === "microInverter")
    return [
      ...(value.acCircuit === undefined ? [] : [value.acCircuit]),
      value.type,
      ...value.modules,
    ];

  if (value.kind === "optimizer") return [value.type, ...value.modules];

  return value.kind === "acCircuit" ? value.microInverters : [];
}

/** `related`, and a string's modules, which a string selected outlines (#1027). */
const wholeOf = (value: Derived): readonly Id[] =>
  value.kind === "string" ? value.modules : related(value);

/** `reading` with what a label of its objects says of others, as `engine` reads them: a module's
 * label names its string or circuit and its place in the wiring order, a device's its type and
 * modules, a circuit's its micro-inverters and their types. Three steps reach the farthest, a
 * circuit's micro-inverters' types. */
function withStrings(engine: Pick<Engine, "read">, reading: Reading): Reading {
  return [0, 1, 2].reduce((read) => withRead(engine, read, wholeOf), reading);
}

/** What `engine` reads of `ids` and of their modules' strings; none for none, or refused. */
export function readOf(engine: Pick<Engine, "read">, ids: readonly Id[]): Reading | undefined {
  if (ids.length === 0) return undefined;

  const reading = engine.read(ids);

  return "refused" in reading ? undefined : withStrings(engine, reading);
}
