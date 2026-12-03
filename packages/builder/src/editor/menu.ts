// The in-scene context menu (ADR 31 *Every action in the menu*, #923): the verbs for the
// selection whose modes are offered, each with why it cannot be done where it cannot. Specs that
// bring objects add their kinds to the verbs that take them (#909, #910).
import type { CheckCode, Code, DeviceEquipmentKind, Id } from "@sunreye/scene";
import type { Adding } from "./adding.ts";
import type { Grounding } from "./ground-adding.ts";
import type { Pixel } from "./camera.ts";
import {
  EDIT_POINTS,
  edits,
  DEVICE_KINDS,
  EQUIPMENT_KINDS,
  GROUND,
  type Filter,
  type Kind,
  type Mode,
  type Picked,
} from "./filter.ts";
import type { Ready } from "./ready.ts";
import type { AddingRoofItem } from "./roof-adding.ts";
import type { FaceModuling } from "./face-modules.ts";
import type { DeviceAction } from "./device-actions.ts";
import type { StringAction, WireAction } from "./wire-actions.ts";

/** What the menu offers for a selection. */
export type Verb =
  | "move"
  | "rotate"
  | "resize"
  | "editShape"
  | "duplicate"
  | "delete"
  | "properties";

/** Why a verb cannot be done: an engine's code, or one of the editor's own. */
export type Why = Exclude<Code, CheckCode> | "one_object" | "roof_not_here" | "no_device";

/** An equipment object asked for: of a kind, for a device (#977). */
export type Equipping = `add.${DeviceEquipmentKind}.${number}`;

/** The drawing tools the ground's menu starts, and Lay row, where the filter in force offers them
 * or another level does (#1017). */
export type DrawingMode = "line" | "rectangle" | "roofFromLines" | "fence" | "layRow";

/** What a menu item asks for: a verb on the selection, "Ansicht ausrichten" on an edge in the Plan
 * camera (ADR 32), a point inserted where an edge was pressed in Edit shape, a ready dormer on a
 * sloped roof face, a ready roof or an obstacle on empty ground, an opening or an equipment object
 * on a wall or the ground, or, in Roof from lines, a step marked or the roof made. */
export type Choice =
  | Verb
  | "alignView"
  | "roofView"
  | "insertPoint"
  | Ready
  | Adding
  | AddingRoofItem
  | Grounding
  | Equipping
  | "add.equipment"
  | FaceModuling
  | WireAction
  | DeviceAction
  | StringAction
  | "eave"
  | "gable"
  | "step"
  | "makeRoof"
  | "confirm"
  | DrawingMode;

export interface Item {
  readonly action: Choice;
  /** Where it cannot be done: why. */
  readonly why?: Why;
  /** The string a wiring item wires into, or the optimizer or micro-inverter type it attaches, by
   * its name. */
  readonly name?: string;
  /** A choice that is the current one, in a submenu that ticks it (ADR 21). */
  readonly ticked?: true;
  /** The action Enter takes, in a mode's own menu. */
  readonly enter?: true;
}

/** Open beside the pointer. */
export interface Menu {
  readonly at: Pixel;
  /** Opened on the selection by a right click or a press: it is titled by it. A mode's own menu is
   * about no object. */
  readonly about?: true;
  readonly items: readonly Item[];
}

/** In the menu's order. */
const VERBS: readonly Verb[] = [
  "move",
  "rotate",
  "resize",
  "editShape",
  "duplicate",
  "delete",
  "properties",
];

/** The verbs that take one object. */
const SINGLE: ReadonlySet<Verb> = new Set(["resize", "editShape"]);

/** The kinds each verb takes, as the engine's operations take them (ADR 31 *Operations*). */
const TAKES: Record<Verb, readonly Kind[]> = {
  move: [
    "building",
    "part",
    "point",
    "opening",
    "balcony",
    "roofItem",
    "roofWindow",
    "module",
    "moduleField",
    "rackField",
    ...EQUIPMENT_KINDS,
    ...GROUND,
  ],
  rotate: ["building", "part", "point", "roofItem", "roofWindow", "module", "rackField", ...GROUND],
  resize: [
    "building",
    "part",
    "opening",
    "balcony",
    "roofItem",
    "roofWindow",
    "moduleField",
    "rackField",
    ...GROUND,
  ],
  [EDIT_POINTS]: ["building", "part", "fence"],
  duplicate: ["building", "part", "opening", "balcony", "roofItem", "roofWindow", ...GROUND],
  delete: [
    "building",
    "part",
    "face",
    "edge",
    "point",
    "opening",
    "balcony",
    "roofItem",
    "roofWindow",
    "existingPv",
    "module",
    "moduleField",
    "rackField",
    "optimizer",
    "microInverter",
    "string",
    "acCircuit",
    ...DEVICE_KINDS,
    ...GROUND,
  ],
  properties: [],
};

/** What Enter asks, where a mode has an action it takes: Roof from lines makes the roof, Wire wires
 * what is to wire into the string it lights. */
const CONFIRMING: readonly Mode[] = ["roofFromLines", "wire"];

/** What Roof from lines asks: an outer line made an eave, a gable end or a step, and the roof. */
const LINE_ACTIONS: ReadonlySet<string> = new Set(["eave", "gable", "step", "makeRoof"]);

const isLine = (action: string): action is "eave" | "gable" | "step" | "makeRoof" =>
  LINE_ACTIONS.has(action);

/** Whether `action` is offered where `modes` are and `pickable` is let pick: a mode the filter
 * offers, Delete and Properties everywhere, and Duplicate where its copy can be picked and
 * moved, which of Home's filters only Dach does (ADR 31). */
export function offered(
  action: Mode | Verb | "insertPoint" | "eave" | "gable" | "step" | "makeRoof" | "confirm",
  modes: readonly Mode[],
  pickable: readonly Kind[],
): boolean {
  if (action === "delete" || action === "properties") return true;

  // A point is inserted in Edit shape, on the edge it picked.
  if (action === "insertPoint") return modes.includes("editShape");

  // Roof from lines marks a step and makes the roof of the lines it picked.
  if (action === "confirm") return CONFIRMING.some((mode) => modes.includes(mode));

  if (isLine(action)) return modes.includes("roofFromLines");

  if (action !== "duplicate") return modes.includes(action);

  return modes.includes("move") && pickable.some((kind) => TAKES.duplicate.includes(kind));
}

/** Whether Duplicate takes every kind of `selection`: its key copies nothing it does not take. */
export const duplicates = (selection: readonly Picked[]): boolean =>
  selection.every(({ kind }) => TAKES.duplicate.includes(kind));

/** Whether Delete leaves `selection` alone: a roof face where the filter lets pick neither parts
 * nor modules. A stage never touches what it does not own (ADR 31). */
export function roofKept(selection: readonly Picked[], pickable: readonly Kind[]): boolean {
  return (
    !pickable.includes("part") &&
    !pickable.includes("module") &&
    selection.some(({ kind }) => kind === "face")
  );
}

/** Whether Delete on a roof face clears its modules: Module's stage owns them, not the face. */
export const clears = (pickable: readonly Kind[]): boolean =>
  !pickable.includes("part") && pickable.includes("module");

/** Why `verb` cannot be done on `selection`, a filter letting `pickable` pick; none where it
 * can. Properties takes any kind. */
function whyNot(
  verb: Verb,
  selection: readonly Picked[],
  pickable: readonly Kind[],
  grounded: Grounded,
): Why | undefined {
  const takes = TAKES[verb];

  const taken = ({ id, kind }: Picked): boolean =>
    takes.includes(kind) || (verb === "rotate" && isEquipment(kind) && grounded(id));

  // The grid object goes only with the last building (#983).
  if (verb === "delete" && selection.some(({ kind }) => kind === "grid")) return "grid_stays";

  if (verb !== "properties" && !selection.every((picked) => taken(picked))) return "wrong_kind";

  if (verb === "delete" && roofKept(selection, pickable)) return "roof_not_here";

  return SINGLE.has(verb) && selection.length > 1 ? "one_object" : undefined;
}

/** `items` as `filter` offers them: one that only shows offers no edit. Properties is offered
 * where the inspector is a `sheeted` sheet, and there alone. A verb the object's kind never takes
 * is left out (ADR 31 *The menu*); one blocked only now stays, with its reason. */
export function shownIn(
  filter: Pick<Filter, "edits">,
  items: readonly Item[],
  sheeted: boolean,
): readonly Item[] {
  const shown = items.filter(
    ({ action, why }) =>
      why !== "wrong_kind" && (action === "properties" ? sheeted : edits(filter)),
  );

  // A roof face's Delete is its Alle Module löschen, which it offers where it holds any.
  return shown.some(({ action }) => action === "fillFace")
    ? shown.filter(({ action }) => action !== "delete")
    : shown;
}

/** Whether a picked element stands on the ground: Rotate turns an equipment object there, not one
 * on a wall (#980, #981). */
export type Grounded = (id: Id) => boolean;

const NOWHERE: Grounded = () => false;

const isEquipment = (kind: Kind): boolean =>
  EQUIPMENT_KINDS.some((equipment) => equipment === kind);

/** The items for `selection` where `modes` are offered and `pickable` is let pick; none for
 * nothing selected. */
export function itemsFor(
  selection: readonly Picked[],
  modes: readonly Mode[],
  pickable: readonly Kind[],
  grounded: Grounded = NOWHERE,
): readonly Item[] {
  if (selection.length === 0) return [];

  return VERBS.flatMap((action): Item[] => {
    if (!offered(action, modes, pickable)) return [];

    const why = whyNot(action, selection, pickable, grounded);

    return [why === undefined ? { action } : { action, why }];
  });
}

/** The modes `filter` offers that cannot be done on `selection`, each with why, as the menu says
 * it: the rail greys them and their keys choose nothing (#966). */
export function unavailableOf(
  selection: readonly Picked[],
  { modes, pickable }: Pick<Filter, "modes" | "pickable">,
  grounded: Grounded = NOWHERE,
): Readonly<Partial<Record<Mode, Why>>> {
  return Object.fromEntries(
    itemsFor(selection, modes, pickable, grounded).flatMap(({ action, why }) =>
      why !== undefined && modes.some((mode) => mode === action) ? [[action, why]] : [],
    ),
  );
}
