// The inspector's rows and drilled objects by their names (ADR 31 *Lists*, #941).
import type { EquipmentKind, ObstacleKind, OpeningKind } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";
import type { Fact, Wall } from "./facts.ts";
import { EQUIPMENT_KINDS, type Kind } from "./filter.ts";
import { titleOf } from "./level-words.ts";
import type { Row, RowName } from "./listing.ts";
import { shownNumber } from "./numbers.ts";
import type { Inspected } from "./picking.ts";
import type { Counted } from "./row-groups.ts";

const ROWS = {
  building: m.editor_row_building,
  drawing: m.editor_row_drawing,
  part: m.editor_row_part,
  dormer: m.editor_row_dormer,
  face: m.editor_row_face,
  window: m.editor_row_window,
  frenchWindow: m.editor_row_french_window,
  frontDoor: m.editor_row_front_door,
  garageDoor: m.editor_row_garage_door,
  roofChimney: m.editor_row_roof_chimney,
  roofWindow: m.editor_row_roof_window,
  existingPv: m.editor_row_existing_pv,
  rackField: m.editor_row_rack_field,
  moduleField: m.editor_row_module_field,
  moduleType: m.editor_row_module_type,
  balcony: m.editor_row_balcony,
  box: m.editor_row_box,
  cylinder: m.editor_row_cylinder,
  tree: m.editor_row_tree,
  hedge: m.editor_row_hedge,
  groundSurface: m.editor_row_ground_surface,
  fence: m.editor_row_fence,
  carPlace: m.editor_row_car_place,
  inverter: m.editor_row_inverter,
  battery: m.editor_row_battery,
  meter: m.editor_row_meter,
  wallbox: m.editor_row_wallbox,
  grid: m.editor_row_grid,
} satisfies Record<RowName, (inputs: Readonly<{ number: number }>) => string>;

/** What a roof item is called where no row names it. */
const ITEM_TITLES = new Map<string, () => string>([
  ["roofChimney", m.editor_roof_chimney],
  ["roofWindow", m.editor_roof_window],
  ["existingPv", m.editor_existing_pv],
  ["rackField", m.editor_rack_field],
  ["module", m.editor_module],
  ["moduleField", m.editor_module_field],
  ["optimizer", m.editor_kind_optimizer],
  ["microInverter", m.editor_kind_micro_inverter],
  ["acCircuit", m.editor_kind_ac_circuit],
]);

/** What an obstacle is called where no row names it, as its rows are. */
const OBSTACLE_WORDS = {
  box: m.editor_obstacle_box,
  cylinder: m.editor_obstacle_cylinder,
  tree: m.editor_obstacle_tree,
  hedge: m.editor_obstacle_hedge,
} satisfies Record<ObstacleKind, () => string>;

/** What the first of a kind that is told by its role alone is called: "Haus", "Wechselrichter". */
function firstWords(name: RowName): string | undefined {
  if (name === "building") return m.editor_row_house();

  const kind = EQUIPMENT_KINDS.find((each) => each === name);

  return kind === undefined ? undefined : EQUIPMENT_WORDS[kind]();
}

/** What a row calls its object: its name, else its kind and number; the first building is "Haus". */
export const rowWords = ({ name, number, label }: Pick<Row, "name" | "number" | "label">): string =>
  label ?? (number === 1 ? firstWords(name) : undefined) ?? ROWS[name]({ number });

/** The name the object `one` is shown by where it has none of its own, which its name field
 * shows in its place: its building's row in the list ("Haus", "Gebäude 2") numbered afresh, else
 * the page's own title. */
export function shownName(
  one: Pick<Inspected, "building" | "kind" | "values">,
  listed: readonly Row[],
): string {
  const row = listed.find(({ id, kind }) => kind === "building" && id === one.building);

  return row === undefined ? objectWords(one) : rowWords({ name: row.name, number: row.number });
}

/** The openings by their names: in the add list, and over one's numbers. */
export const OPENING_WORDS = {
  window: m.editor_opening_window,
  frenchWindow: m.editor_opening_french_window,
  frontDoor: m.editor_opening_front_door,
  garageDoor: m.editor_opening_garage_door,
} satisfies Record<OpeningKind, () => string>;

/** What each kind of equipment object is called. */
const EQUIPMENT_WORDS = {
  inverter: m.editor_kind_inverter,
  battery: m.editor_kind_battery,
  meter: m.editor_kind_meter,
  wallbox: m.editor_kind_wallbox,
  grid: m.editor_kind_grid,
} satisfies Record<EquipmentKind, () => string>;

/** What the inspector calls an element of each kind; the others are "other". */
const KIND_WORDS = new Map<Kind, () => string>([
  ["building", m.editor_kind_building],
  ["opening", m.editor_kind_opening],
  ["balcony", m.editor_balcony],
  ["railing", m.editor_kind_railing],
  ["obstacle", m.editor_kind_obstacle],
  ["groundSurface", m.editor_kind_ground_surface],
  ["fence", m.editor_kind_fence],
  ["carPlace", m.editor_kind_car_place],
  ["groundRackField", m.editor_rack_field],
  ["part", m.editor_kind_part],
  ["face", m.editor_kind_face],
  ...EQUIPMENT_KINDS.map((kind) => [kind, EQUIPMENT_WORDS[kind]] as const),
]);

/** What the inspector calls an element of `kind`. */
export const kindWords = (kind: Kind): string => (KIND_WORDS.get(kind) ?? m.editor_kind_other)();

export interface Titles {
  readonly title: string;
  /** The page above's, on the back button; none at the root. */
  readonly back?: string;
}

/** The title of the inspector's page that `view` shows, and of the page above it: a level's list. */
export function titlesOf({ inspected, level, listed }: View): Titles {
  if (inspected.length > 0) return { title: objectTitle(inspected, listed), back: titleOf(level) };

  // The inspector has no root: a level's list is its first page.
  return { title: titleOf(level) };
}

/** The title of the inspector drilled to `inspected`: its row's name where the level lists it. */
export function objectTitle(inspected: readonly Inspected[], listed: readonly Row[]): string {
  const [one, ...more] = inspected;

  if (one === undefined || more.length > 0)
    return m.editor_selected_count({ count: inspected.length });

  const row = listed.find(({ id, part }) => id === one.id || part === one.id);

  if (row !== undefined) return rowWords(row);

  // A circuit's page is headed by its name, as a string's; its label says its kind.
  return one.values?.kind === "acCircuit" ? one.values.name : objectWords(one);
}

/** What an object of `kind` with `values` is called where no row names it: in the inspector's
 * title and on its label. */
export function objectWords({ kind, values }: Pick<Inspected, "kind" | "values">): string {
  const item = ITEM_TITLES.get(values?.kind ?? "");

  if (item !== undefined) return item();

  if (values?.kind === "obstacle") return OBSTACLE_WORDS[values.obstacle.kind]();

  if (values?.kind === "string") return values.name;

  return values?.kind === "opening" ? OPENING_WORDS[values.opening]() : kindWords(kind);
}

/** A row's one fact, in its words: a size in metres, or a count. */
export function factWords(fact: Fact): string {
  if ("text" in fact) return fact.text;

  if ("count" in fact) return String(fact.count);

  return m.editor_menu_facts_size({
    width: shownNumber(fact.size[0], 2),
    height: shownNumber(fact.size[1], 2),
  });
}

const WALLS = {
  north: m.editor_wall_north,
  east: m.editor_wall_east,
  south: m.editor_wall_south,
  west: m.editor_wall_west,
} satisfies Record<Wall["direction"], (inputs: Readonly<{ length: string }>) => string>;

/** A wall by the side it faces and its length. */
export const wallWords = ({ direction, length }: Wall): string =>
  WALLS[direction]({ length: shownNumber(length, 2) });

/** What stands on a building, by kind. */
export const COUNTED_WORDS = {
  face: m.editor_kind_roofs,
  dormer: m.editor_kind_dormers,
  opening: m.editor_kind_openings,
  roofWindow: m.editor_kind_roof_windows,
  balcony: m.editor_kind_balconies,
} satisfies Record<Counted, () => string>;
