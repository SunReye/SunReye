// Filters (ADR 31 *Filters*, #908): what a host lets a person pick, and which modes it offers, at
// one stage of work. The host names its own; the editor resolves what a pointer strikes through
// the filter in force.
import type { DeviceEquipmentKind, EquipmentKind, Hit, Id, RailingSide } from "@sunreye/scene";

/** The modes (ADR 31), each registered by the ticket that builds it. */
export type Mode =
  | "select"
  | "move"
  | "rotate"
  | "resize"
  | "editShape"
  | "line"
  | "rectangle"
  | "roofFromLines"
  | "fence"
  | "layRow"
  | "wire";

/** Edit shape by its mode's name, for where a key of an object names it. */
export const EDIT_POINTS = "editShape" satisfies Mode;

/** What a filter can let pick (ADR 31 *Filters*): the scene's elements and the objects later
 * specs bring (#909, #910, #912). */
export type Kind =
  | "building"
  | "part"
  | "face"
  | "edge"
  | "point"
  | "opening"
  | "balcony"
  | "railing"
  | "obstacle"
  | "groundSurface"
  | "fence"
  | "carPlace"
  | "groundRackField"
  | "neighbour"
  | "module"
  | "moduleField"
  | "rackField"
  | "roofItem"
  | "roofWindow"
  | "existingPv"
  | "optimizer"
  | "microInverter"
  | "string"
  | "acCircuit"
  | EquipmentKind;

export interface Filter {
  /** The host's name for it. */
  readonly name: string;
  readonly pickable: readonly Kind[];
  /** Select among them: Esc returns there. */
  readonly modes: readonly Mode[];
  /** Shows the irradiance map on the roof (ADR 37, #1001): the host's Module filter and, with
   * its Ertrag level, that one. */
  readonly map?: true;
  /** False where it shows and edits nothing (ADR 31, Ertrag): no Delete, no typed value. */
  readonly edits?: boolean;
  /** Keeps time: the time slider moves the sun (ADR 35, #1003), the host's Ertrag filter. */
  readonly time?: true;
}

/** Whether `filter` edits the scene: every filter but one that only shows (ADR 31, Ertrag). */
export const edits = (filter: Pick<Filter, "edits">): boolean => filter.edits !== false;

/** One selected element and what kind it is: a building has no value of its own to tell it. A
 * railing is a side of a balcony's (ADR 35): its id is the balcony's, with the side. */
export interface Picked {
  readonly id: Id;
  readonly kind: Kind;
  readonly side?: RailingSide;
}

/** What stands on the ground, each its own building and part (ADR 35): it picks itself. */
export const GROUND = [
  "obstacle",
  "groundSurface",
  "carPlace",
  "fence",
  "groundRackField",
] as const satisfies Kind[];

/** Every kind of equipment object, in the lists' order, the grid object last, as it names no
 * device (#983): the one list of them, as `EquipmentKind` is the one type. */
export const EQUIPMENT_KINDS = [
  "inverter",
  "battery",
  "meter",
  "wallbox",
  "grid",
] as const satisfies readonly EquipmentKind[];

/** The kinds of equipment object a device is: all but the grid object. */
export const DEVICE_KINDS: readonly DeviceEquipmentKind[] = EQUIPMENT_KINDS.filter(
  (kind) => kind !== "grid",
);

const GROUNDED = new Set<string>(GROUND);

/** Whether a hit of `kind` is on the ground. */
export const isOnGround = (kind: string): kind is (typeof GROUND)[number] => GROUNDED.has(kind);

const ITSELF: ReadonlySet<string> = new Set([
  "opening",
  "balcony",
  "roofItem",
  "existingPv",
  "module",
  ...EQUIPMENT_KINDS,
]);

/** Whether a hit of `kind` picks what it struck itself, not a part, a building or a face. */
export const picksItself = (
  kind: Hit["kind"],
): kind is
  | "opening"
  | "balcony"
  | "roofItem"
  | "existingPv"
  | "module"
  | EquipmentKind
  | (typeof GROUND)[number] => ITSELF.has(kind) || isOnGround(kind);

/** What a hit picks, nearest the object first: an opening, a balcony, a roof item, existing PV, a
 * module or what stands on the ground itself, then a part before its building, a face last, so a
 * click in Dach picks the part, in Module the roof face. A wall picks no face, and an item the
 * filter does not let pick picks nothing behind it. A module's optimizer or micro-inverter, a
 * marker on it, picks before it where the filter lets pick them (ADR 34). A balcony's railing
 * side picks where the filter lets pick one, as the side struck (ADR 35). */
export function pickedBy({ pickable }: Readonly<Filter>, hit: Readonly<Hit>): Picked | undefined {
  const marked = markedBy(pickable, hit);

  if (marked !== undefined) return marked;

  const struck = hit.kind;
  const racked = rackedBy(pickable, hit);

  if (racked !== undefined) return racked;

  if (picksItself(struck))
    return pickable.includes(struck) ? { id: hit.id, kind: struck } : undefined;

  const candidates: readonly Picked[] = [
    { id: hit.part, kind: "part" },
    { id: hit.building, kind: "building" },
    ...(hit.kind === "face" ? [{ id: hit.id, kind: "face" as const }] : []),
  ];

  return candidates.find(({ kind }) => pickable.includes(kind));
}

/** What a hit on a ground rack field's module picks where the filter lets pick the rack field
 * (ADR 35 *Racks*): the rack field itself, as its footprint does. A ground item names itself as
 * its building, which no module of a roof field does. */
function rackedBy(pickable: Filter["pickable"], hit: Readonly<Hit>): Picked | undefined {
  const on = hit.kind === "module" && hit.field !== undefined && hit.field === hit.building;

  return on && pickable.includes("groundRackField")
    ? { id: hit.field ?? hit.id, kind: "groundRackField" }
    : undefined;
}

/** What a hit picks before the element it struck: a balcony's railing side, or a module's
 * optimizer or micro-inverter, where the filter lets pick it. */
function markedBy(pickable: Filter["pickable"], hit: Readonly<Hit>): Picked | undefined {
  if (hit.kind === "balcony" && hit.side !== undefined && pickable.includes("railing"))
    return { id: hit.id, kind: "railing", side: hit.side };

  if (hit.optimizer !== undefined && pickable.includes("optimizer"))
    return { id: hit.optimizer, kind: "optimizer" };

  return hit.microInverter !== undefined && pickable.includes("microInverter")
    ? { id: hit.microInverter, kind: "microInverter" }
    : undefined;
}

/** The kind a box selects: what a click on a roof face would pick. Buildings are never boxed:
 * no answer names one's kind, so the editor cannot list them. */
export function boxedKind({ pickable }: Readonly<Filter>): "part" | "face" | undefined {
  if (pickable.includes("part")) return "part";

  return !pickable.includes("building") && pickable.includes("face") ? "face" : undefined;
}

/** Whether a right click on `hit`, which picks `picked`, keeps `selection`: it holds what it
 * picks, or the rack field whose module it struck. */
export const keptBy = (
  selection: readonly Picked[],
  picked: Picked | undefined,
  hit: Readonly<Hit> | undefined,
): boolean =>
  selection.some(
    ({ id, kind }) => id === picked?.id || (kind === "rackField" && id === hit?.field),
  );

/** `selection` with `picked` taken out where it is in it, else added. */
export function toggled(selection: readonly Picked[], picked: Picked): readonly Picked[] {
  const without = selection.filter(({ id }) => id !== picked.id);

  return without.length < selection.length ? without : [...selection, picked];
}
