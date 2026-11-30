// Adding equipment objects (ADR 34, #977, #979): the plant's devices the host hands over, each with
// the kinds it is, and "+" on the Equipment level, which hangs one for a device of a kind that has
// no object yet in the first free place on a wall: the buildings' walls in their order; or a
// wall's menu, at its wall spot (`equipment-spot.ts`). The new one is picked where the filter
// picks it. A kind joins by `EQUIPMENT_KINDS`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedPlace, Answer, Engine, EquipmentKind, Hit, Refused } from "@sunreye/scene";
import { ADD_EQUIPMENT, chooser, refusedIn, spotMenu } from "./equipment-spot.ts";
import type { Equipping, Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";

/** One of the plant's devices: the core's id, its name, and the kinds of equipment it is; a
 * hybrid inverter is an inverter and a battery. */
export interface PlantDevice {
  readonly id: number;
  readonly name: string;
  readonly kinds: readonly EquipmentKind[];
}

/** The kinds of equipment object, in the list's order: a kind joins here. */
export const EQUIPMENT_KINDS: readonly EquipmentKind[] = [
  "inverter",
  "battery",
  "meter",
  "wallbox",
];

const EQUIPPING = new RegExp(`^add\\.(${EQUIPMENT_KINDS.join("|")})\\.(\\d+)$`, "u");

/** An equipment object asked for: for a device of a kind, or at a wall spot, its device still to
 * choose. */
export type Equipment = Equipping | typeof ADD_EQUIPMENT;

export const isEquipping = (action: string): action is Equipment =>
  action === ADD_EQUIPMENT || EQUIPPING.test(action);

/** What the add list offers: one object for a device of a kind, by the device's name. */
export interface EquipmentOffer {
  readonly action: Equipping;
  readonly kind: EquipmentKind;
  readonly device: number;
  readonly name: string;
}

export interface Equipments {
  readonly engine: Pick<Engine, "apply">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** The plant's devices; none where the host hands none. */
  readonly plant?: readonly PlantDevice[] | undefined;
}

export class EquipmentAdds {
  readonly #reach: Equipments;

  constructor(reach: Equipments) {
    this.#reach = reach;
  }

  /** Each device's kinds the filter picks that have no object yet, devices in the host's order:
   * the add list's. */
  get offered(): readonly EquipmentOffer[] {
    const { pickable } = this.#reach.picks.filter;

    return this.#left.filter(({ kind }) => pickable.includes(kind));
  }

  /** Each device's kinds that have no object yet, whatever the filter: a wall's menu's. */
  get #left(): readonly EquipmentOffer[] {
    const { picks, plant = [] } = this.#reach;
    const { elements } = picks.known;

    const standing = (kind: EquipmentKind, device: number) =>
      elements.some((element) => element.kind === kind && element.device === device);

    return plant.flatMap(({ id: device, name, kinds }) =>
      EQUIPMENT_KINDS.flatMap((kind) =>
        kinds.includes(kind) && !standing(kind, device)
          ? [{ action: `add.${kind}.${device}` as const, kind, device, name }]
          : [],
      ),
    );
  }

  /** The filter picks a kind of equipment object. */
  get picked(): boolean {
    const { pickable } = this.#reach.picks.filter;

    return EQUIPMENT_KINDS.some((kind) => pickable.includes(kind));
  }

  /** What a right click that struck `hit` offers. */
  menu(hit: Hit | undefined): ReturnType<typeof spotMenu> {
    return spotMenu(hit, this.#left, this.picked);
  }

  /** Whether `equipment` is offered: from the open menu at its wall spot, or from the list. */
  offers(equipment: Equipment, menu: boolean): boolean {
    const spot = menu && this.#reach.picks.shown.wallSpot !== undefined;

    if (equipment === ADD_EQUIPMENT) return spot && this.#left.length > 0;

    return (spot ? this.#left : this.offered).some(({ action }) => action === equipment);
  }

  /** Adds what `equipment` names: chosen from `menu`, at its wall spot, a second menu choosing
   * the device where several are left; else in the first free place on a wall. */
  add(equipment: Equipment, menu: Menu | undefined): void {
    const { picks } = this.#reach;
    const spot = menu === undefined ? undefined : picks.shown.wallSpot;
    const left = spot === undefined ? this.offered : this.#left;
    const [only, ...more] = left;

    if (menu !== undefined && spot !== undefined && equipment === ADD_EQUIPMENT) {
      if (only !== undefined && more.length === 0) this.#hang(only, [{ spot }], menu, equipment);
      else picks.open(menu.at, chooser(left));

      return;
    }

    const offer = left.find(({ action }) => action === equipment);

    if (offer !== undefined)
      this.#hang(offer, spot === undefined ? this.#walls : [{ spot }], menu, equipment);
  }

  /** The first place on a building's walls, the buildings in their order. */
  get #walls(): readonly AddedPlace[] {
    const parts = this.#reach.picks.known.elements.filter((element) => element.kind === "part");

    return [...new Set(parts.map(({ building }) => building))].map((on) => ({ on }));
  }

  /** Hangs `offer` at the first of `places` that takes it; the last refusal is told, in `menu`
   * in place of `chosen` where it was chosen from one. */
  #hang(
    { kind, device }: EquipmentOffer,
    places: readonly AddedPlace[],
    menu: Menu | undefined,
    chosen: Equipment,
  ): void {
    const { engine, picks, stepped } = this.#reach;
    let answer: Answer | Refused | undefined;

    for (const place of places) {
      answer = engine.apply({
        op: "add",
        object: { kind: "equipment", equipment: kind, device },
        place,
      });

      if (!("refused" in answer)) break;
    }

    if (answer === undefined) return;

    const taken = stepped(answer);

    if ("refused" in answer) {
      if (menu !== undefined) picks.open(menu.at, refusedIn(menu, chosen, answer.refused.code));
    } else if (taken && picks.filter.pickable.includes(kind))
      picks.take(answer.created.map((id) => ({ id, kind })));
  }
}
