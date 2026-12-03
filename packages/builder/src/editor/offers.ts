// What the add lists and a right click offer to add (ADR 35 *Ready shapes*, *Openings*, #928, #945,
// #948, #950, #977): ready roofs and dormers, openings, roof chimneys and windows, obstacles and
// equipment objects. Each is one undo step, and what it made is selected.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Engine, Id, Operation, Ray, RailingSide } from "@sunreye/scene";
import { add, addable, isAdding, wallsOf, type Adding } from "./adding.ts";
import { EquipmentAdds, isEquipping } from "./equipment-adding.ts";
import type { EquipmentOffer, Equipments } from "./equipment-adding.ts";
import { Ground, isGrounding, type Grounding } from "./ground-adding.ts";
import type { Equipping, Item, Menu } from "./menu.ts";
import { isReady, madeBy, Readies, slopedOf, type Ready } from "./ready.ts";
import { ADD_RACK, addRoofItem, faceOf, isAddingRoofItem, roofItemAddable } from "./roof-adding.ts";
import type { AddingRoofItem } from "./roof-adding.ts";
import {
  faceActedOn,
  faceModulable,
  faceModuled,
  fieldsOn,
  isFaceModuling,
  laidBy,
  LAYING,
  orientationOn,
} from "./face-modules.ts";
import type { FaceModuling, Laying } from "./face-modules.ts";
import { deviceable, deviced, isDeviceAction } from "./device-actions.ts";
import type { DeviceAction } from "./device-actions.ts";
import {
  autoStringable,
  isStringAction,
  stringable,
  strung,
  type StringAction,
} from "./wire-actions.ts";

/** What is added from a list or a menu: a ready shape, an opening, a roof chimney or window, an
 * obstacle, an equipment object, a face's modules, or optimizers and micro-inverters on modules. */
export type Offered =
  | Ready
  | Adding
  | AddingRoofItem
  | Grounding
  | Equipping
  | "add.equipment"
  | FaceModuling
  | DeviceAction
  | StringAction;

/** What is done to the modules selected: a device attached or taken off, a string chosen. */
const onSelection = (action: string): boolean => isDeviceAction(action) || isStringAction(action);

export const isOffered = (action: string): action is Offered =>
  isReady(action) ||
  isAdding(action) ||
  isAddingRoofItem(action) ||
  isGrounding(action) ||
  isEquipping(action) ||
  isFaceModuling(action) ||
  isDeviceAction(action) ||
  isStringAction(action);

/** What the add lists reach: the equipment objects' reach, on the whole engine; the ground under
 * the screen's middle is where an obstacle from the add list goes too. */
export interface Offering extends Equipments {
  readonly engine: Readonly<Engine>;
  /** The filter in force edits: where it does not, nothing is offered (ADR 31). */
  readonly editing: () => boolean;
  /** The host has levels: the ground's menu offers what any of them owns. */
  readonly crossing: boolean;
}

export class Offers {
  readonly #reach: Offering;
  readonly #ready: Readies;
  readonly #ground: Ground;
  readonly #equipment: EquipmentAdds;
  /** What new modules are laid by: the editor's, never stored. */
  #laying: Laying = LAYING;

  /** The one roof face or railing side selected where the filter picks modules: Fill face, and
   * Clear face where it holds modules. */
  get fill(): { readonly clear: boolean; readonly railing: boolean } | undefined {
    const target = faceActedOn(undefined, this.#reach);

    return target === undefined
      ? undefined
      : {
          clear: fieldsOn(this.#reach.engine, target.face, target.side).length > 0,
          railing: target.side !== undefined,
        };
  }

  /** What the ⋯ of the selected face or railing side adds: Clear face, where it holds modules. */
  get cleared(): readonly Item[] {
    return this.fill?.clear === true ? [{ action: "clearFace" }] : [];
  }

  /** What new modules are laid by. */
  get laying(): Laying {
    return this.#laying;
  }

  /** Changes what new modules are laid by. */
  lay(entered: Partial<Laying>): void {
    this.#laying = laidBy(this.#laying, entered);
  }

  /** The orientation a row on roof face `face`, or on the railing `side` of the balcony `face`,
   * names: the one chosen where it has no field. */
  orientationOn(face: Id, side?: RailingSide): Laying["orientation"] | undefined {
    return orientationOn(this.#reach.engine, face, this.#laying, side);
  }

  constructor(reach: Offering) {
    this.#reach = reach;
    this.#ready = new Readies({ engine: reach.engine, known: reach.picks.known });
    this.#ground = new Ground(reach);
    this.#equipment = new EquipmentAdds(reach);
  }

  /** The add list offers the obstacles: the filter picks them. */
  get obstacles(): boolean {
    return this.#ground.offered;
  }

  /** The equipment objects the add list offers: each device's kinds without one. */
  get equipment(): readonly EquipmentOffer[] {
    return this.#equipment.offered;
  }

  /** The filter picks a kind of equipment object: what it offers follows the scene's elements. */
  get equipping(): boolean {
    return this.#equipment.picked;
  }

  /** The add list offers the ready dormers: one sloped roof face is selected. */
  get dormers(): boolean {
    return this.#sloped !== undefined;
  }

  /** The add list offers the openings: the filter picks them and a wall stands. */
  get openings(): boolean {
    return wallsOf(this.#reach) !== undefined;
  }

  /** The add list offers the roof items: the filter picks them and a face is selected. */
  get roofItems(): boolean {
    return faceOf(this.#reach) !== undefined;
  }

  offers(offered: Offered): boolean {
    const { shown } = this.#reach.picks;

    if (!this.#reach.editing()) return false;

    if (isAddingRoofItem(offered)) return this.#roofItemOffered(offered);

    if (isFaceModuling(offered)) return faceActedOn(shown.menu, this.#reach) !== undefined;

    if (isGrounding(offered)) return this.#ground.offers(shown.menu !== undefined);

    if (isEquipping(offered)) return this.#equipment.offers(offered, shown.menu !== undefined);

    if (onSelection(offered)) return this.#reach.picks.selected.length > 0;

    return isReady(offered)
      ? this.#ready.offers(offered, shown.menu !== undefined, this.#sloped)
      : shown.wallSpot !== undefined || this.openings;
  }

  /** A roof item is offered at a face spot, or from the add list where a face is selected; a rack
   * field at a face spot only. */
  #roofItemOffered(offered: AddingRoofItem): boolean {
    return (
      this.#reach.picks.shown.faceSpot !== undefined || (offered !== ADD_RACK && this.roofItems)
    );
  }

  /** Adds what `offered` names, chosen from the `menu` or from an add list. */
  act(offered: Offered, menu?: Menu): void {
    if (isReady(offered))
      this.place(this.#ready.operationOf(offered, menu !== undefined, this.#sloped));
    else if (isAddingRoofItem(offered)) addRoofItem(offered, menu, this.#reach);
    else if (isFaceModuling(offered)) faceModuled(offered, menu, this.#reach, this.#laying);
    else if (isGrounding(offered)) this.#ground.add(offered, menu);
    else if (isEquipping(offered)) this.#equipment.add(offered, menu);
    else if (isDeviceAction(offered)) deviced(offered, this.#reach);
    else if (isStringAction(offered)) strung(offered, this.#reach);
    else add(offered, menu, this.#reach);
  }

  /** What a right click along `ray` offers to add: ready dormers on a sloped roof face where
   * parts are picked, ready roofs on empty ground where the filter draws and obstacles where it
   * picks them, openings and equipment objects on a wall, equipment objects on empty ground where
   * it picks them, or why none of these. */
  menu(ray: Ray): readonly Item[] {
    const { engine, picks } = this.#reach;
    const hit = engine.pick(ray);
    const struck = hit instanceof Object && !("refused" in hit) ? hit : undefined;
    const { crossing } = this.#reach;

    return [
      ...this.#ready.menu(struck, ray, this.#reach.picks.filter, crossing),
      ...addable(struck, this.#reach),
      ...this.#equipment.menu(struck, ray, crossing),
      ...roofItemAddable(struck, this.#reach),
      ...faceModulable(struck, this.#reach),
      ...deviceable(struck, this.#reach),
      ...stringable(struck, this.#reach),
      ...autoStringable(struck, engine, picks.known.elements, picks.filter, crossing),
      ...this.#ground.menu(struck, ray, crossing),
      ...this.#ground.drawable(struck, ray, picks.filter, crossing),
    ];
  }

  /** Runs `operation` as one undo step and selects what it made, where the filter picks it, else
   * keeps the selection; answers whether it was taken. */
  place(operation: Operation | undefined): boolean {
    const { engine, stepped, picks } = this.#reach;
    const answer = operation === undefined ? undefined : engine.apply(operation);

    if (answer === undefined || !stepped(answer) || "refused" in answer) return false;

    const made = madeBy(answer).filter(({ kind }) => picks.filter.pickable.includes(kind));

    if (made.length > 0) picks.take(made);

    return true;
  }

  /** The one sloped roof face selected. */
  get #sloped(): Id | undefined {
    return slopedOf(this.#reach.picks.shown.inspected);
  }
}
