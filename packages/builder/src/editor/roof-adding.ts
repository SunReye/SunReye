// Adding roof items (ADR 35 *Roof chimneys*, *Roof windows*, ADR 31 *A face spot*, #948, #949): from
// a roof face's menu, its centre at the face spot, or from the add list, nearest the middle of the
// selected face. The engine finds the place and says where one does not fit; the new item is
// picked. Existing PV is not added in the builder.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedObject, AddedPlace, Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import type { Item, Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";
import { isRoofItem, ROOF_KINDS } from "./roof-kinds.ts";

/** What each add action adds of a roof item, in its usual size. */
const OBJECTS = {
  "add.roofChimney": { kind: "roofChimney" },
  "add.roofWindow": { kind: "roofWindow" },
} as const satisfies Record<string, AddedObject>;

export type AddingRoofItem = keyof typeof OBJECTS;

export const ADD_CHIMNEY = "add.roofChimney" satisfies AddingRoofItem;
export const ADD_WINDOW = "add.roofWindow" satisfies AddingRoofItem;

/** The actions in the order the add lists and the menu offer them. */
const ACTIONS: readonly AddingRoofItem[] = [ADD_CHIMNEY, ADD_WINDOW];

export const isAddingRoofItem = (action: string): action is AddingRoofItem =>
  ACTIONS.some((one) => one === action);

export interface Lays {
  readonly engine: Pick<Engine, "apply">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** What a right click that struck `hit` offers to add: a chimney and a roof window, on a roof face
 * where the filter lets pick roof items. */
export const roofItemAddable = (
  hit: Hit | undefined,
  { picks }: Lays,
): readonly { action: AddingRoofItem }[] =>
  hit?.kind === "face" && picks.filter.pickable.includes("roofItem")
    ? ACTIONS.map((action) => ({ action }))
    : [];

/** The face the add list adds a roof item on: the one roof face selected, or the face of the one
 * roof item selected. None where the filter picks no roof items. */
export function faceOf({ picks }: Lays): Id | undefined {
  if (!picks.filter.pickable.includes("roofItem")) return undefined;

  const [one, ...more] = picks.shown.inspected;

  if (one === undefined || more.length > 0) return undefined;

  if (one.kind === "face") return one.id;

  const { values } = one;

  return isRoofItem(values) && ROOF_KINDS[values.kind].added ? values.face : undefined;
}

/** Where a roof item is added: at the face spot a `menu`'s right click struck, else on the face
 * the add list adds on. */
function placeOf(menu: Menu | undefined, lays: Lays): AddedPlace | undefined {
  if (menu !== undefined) return lays.picks.shown.faceSpot;

  const on = faceOf(lays);

  return on === undefined ? undefined : { on };
}

/** Adds the roof item `adding` names: chosen from `menu`, at the face spot, where one that does
 * not fit is not added and the menu says why in its place; else nearest the selected face's
 * middle. */
export function addRoofItem(adding: AddingRoofItem, menu: Menu | undefined, lays: Lays): void {
  const { engine, picks, stepped } = lays;
  const place = placeOf(menu, lays);

  if (place === undefined) return;

  const answer = engine.apply({ op: "add", object: OBJECTS[adding], place });
  const taken = stepped(answer);

  if (!("refused" in answer)) {
    if (taken) picks.take(answer.created.map((id) => ({ id, kind: "roofItem" })));

    return;
  }

  if (menu === undefined) return;

  const why: Item = { action: adding, why: answer.refused.code };

  picks.open(
    menu.at,
    menu.items.map((item) => (item.action === adding ? why : item)),
  );
}
