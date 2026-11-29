// Adding roof chimneys (ADR 35 *Roof chimneys*, ADR 31 *A face spot*, #948): from a roof face's
// menu, its centre at the face spot, or from the add list, nearest the middle of the selected
// face. The engine finds the place and says where one does not fit; the new chimney is picked.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedPlace, Answer, Engine, Hit, Id, Refused } from "@sunreye/scene";
import type { Item, Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";

export const ADD_CHIMNEY = "add.roofChimney";

export type AddingChimney = typeof ADD_CHIMNEY;

export const isAddingChimney = (action: string): action is AddingChimney => action === ADD_CHIMNEY;

export interface Lays {
  readonly engine: Pick<Engine, "apply">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

/** What a right click that struck `hit` offers to add: a chimney, on a roof face where the filter
 * lets pick roof items. */
export const chimneyAddable = (
  hit: Hit | undefined,
  { picks }: Lays,
): readonly { action: AddingChimney }[] =>
  hit?.kind === "face" && picks.filter.pickable.includes("roofItem")
    ? [{ action: ADD_CHIMNEY }]
    : [];

/** The face the add list adds a chimney on: the one roof face selected, or the face of the one
 * roof item selected. None where the filter picks no roof items. */
export function faceOf({ picks }: Lays): Id | undefined {
  if (!picks.filter.pickable.includes("roofItem")) return undefined;

  const [one, ...more] = picks.shown.inspected;

  if (one === undefined || more.length > 0) return undefined;

  if (one.kind === "face") return one.id;

  return one.values?.kind === "roofChimney" ? one.values.face : undefined;
}

/** Where a chimney is added: at the face spot a `menu`'s right click struck, else on the face
 * the add list adds on. */
function placeOf(menu: Menu | undefined, lays: Lays): AddedPlace | undefined {
  if (menu !== undefined) return lays.picks.shown.faceSpot;

  const on = faceOf(lays);

  return on === undefined ? undefined : { on };
}

/** Adds a chimney: chosen from `menu`, at the face spot, where one that does not fit is not
 * added and the menu says why in its place; else nearest the selected face's middle. */
export function addChimney(menu: Menu | undefined, lays: Lays): void {
  const { engine, picks, stepped } = lays;
  const place = placeOf(menu, lays);

  if (place === undefined) return;

  const answer = engine.apply({ op: "add", object: { kind: "roofChimney" }, place });
  const taken = stepped(answer);

  if (!("refused" in answer)) {
    if (taken) picks.take(answer.created.map((id) => ({ id, kind: "roofItem" })));

    return;
  }

  if (menu === undefined) return;

  const why: Item = { action: ADD_CHIMNEY, why: answer.refused.code };

  picks.open(
    menu.at,
    menu.items.map((item) => (item.action === ADD_CHIMNEY ? why : item)),
  );
}
