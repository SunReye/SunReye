// Adding openings (ADR 35 *Openings*, *A wall spot*, #945): a window, a French window, a front
// door or a garage door from a wall's menu, its middle at the wall spot, or from the add list, in
// the first free place on a wall. The engine finds the place and says where one does not fit; the
// new opening is picked at once. Its typed sizes are Resize's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type {
  AddedPlace,
  Answer,
  Engine,
  Hit,
  Id,
  OpeningKind,
  Operation,
  Refused,
} from "@sunreye/scene";
import type { Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";

const OPENINGS: readonly OpeningKind[] = ["window", "frenchWindow", "frontDoor", "garageDoor"];

/** An opening asked for, from the menu or the add list. */
export type Adding = `add.${OpeningKind}`;

/** The openings by what each asks for, in the lists' and the menu's order. */
export const ADD_ACTIONS = OPENINGS.map((kind) => `add.${kind}` as const);

const ADD_ITEMS = ADD_ACTIONS.map((action) => ({ action }));

const KINDS = new Map<string, OpeningKind>(OPENINGS.map((kind) => [`add.${kind}`, kind]));

export const isAdding = (action: string): action is Adding => KINDS.has(action);

/** An opening's and a roof chimney's sizes the inspector takes a typed value for. */
const SIZES = {
  openingWidth: "width",
  openingHeight: "height",
  sill: "sill",
  chimneyWidth: "width",
  chimneyDepth: "depth",
  chimneyHeight: "height",
} as const;

export type Sizing = keyof typeof SIZES;

export const isSizing = (field: string): field is Sizing => field in SIZES;

/** The Resize that sets the size `field` of the opening or roof chimney `id`. */
export const sizing = (id: Id, field: Sizing, value: number): Operation => ({
  op: "resize",
  id,
  handle: SIZES[field],
  value,
});

export interface Adds {
  readonly engine: Pick<Engine, "apply">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** What a right click that struck `hit` offers to add: the openings, on a wall where the filter
 * lets pick them. */
export const addable = (hit: Hit | undefined, { picks }: Adds): readonly { action: Adding }[] =>
  hit?.wallSpot !== undefined && picks.filter.pickable.includes("opening") ? ADD_ITEMS : [];

/** Whose walls the add list adds on: the one building or part selected, a selected opening's
 * part, else the scene's first building with walls. None where the filter picks no openings. */
export function wallsOf({ picks }: Adds): Id | undefined {
  if (!picks.filter.pickable.includes("opening")) return undefined;

  const [one, ...more] = picks.picked;
  const { known } = picks;

  if (one !== undefined && more.length === 0) {
    if (one.kind === "building" || one.kind === "part") return one.id;

    if (one.kind === "opening") return known.elementOf(one.id)?.part;
  }

  return known.elements.find(({ kind }) => kind === "part")?.building;
}

/** Where an opening is added: at the wall spot a `menu`'s right click struck, else on whose
 * walls the add list adds; none where no wall stands. */
function placeOf(menu: Menu | undefined, adds: Adds): AddedPlace | undefined {
  const spot = menu === undefined ? undefined : adds.picks.shown.wallSpot;
  const on = spot === undefined ? wallsOf(adds) : undefined;

  if (spot !== undefined) return { spot };

  return on === undefined ? undefined : { on };
}

/** Adds what `adding` names: chosen from `menu`, at the wall spot its right click struck, where
 * one that does not fit is not added and the menu says why in its place; else in the first free
 * place on a wall. The new opening is picked. */
export function add(adding: Adding, menu: Menu | undefined, adds: Adds): void {
  const { engine, picks, stepped } = adds;
  const opening = KINDS.get(adding);
  const place = placeOf(menu, adds);

  if (opening === undefined || place === undefined) return;

  const answer = engine.apply({ op: "add", object: { kind: "opening", opening }, place });
  const taken = stepped(answer);

  if ("refused" in answer) {
    if (menu !== undefined) picks.open(menu.at, refusedIn(menu, adding, answer));
  } else if (taken) picks.take(answer.created.map((id) => ({ id, kind: "opening" })));
}

/** The items of `menu` with why `adding` was refused in its place. */
const refusedIn = ({ items }: Menu, adding: Adding, { refused }: Refused): Menu["items"] =>
  items.map((item) => (item.action === adding ? { action: adding, why: refused.code } : item));
