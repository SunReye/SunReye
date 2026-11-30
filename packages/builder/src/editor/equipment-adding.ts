// Adding equipment objects (ADR 34, #977): the plant's devices the host hands over, each with the
// kinds it is, and "+" on the Equipment level, which hangs one for a device of a kind that has no
// object yet in the first free place on a wall: the buildings' walls in their order. The new one
// is picked. A kind joins by `EQUIPMENT_KINDS`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, EquipmentKind, Refused } from "@sunreye/scene";
import type { Equipping } from "./menu.ts";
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

export const isEquipping = (action: string): action is Equipping => EQUIPPING.test(action);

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

  /** Each device's kinds the filter picks that have no object yet, devices in the host's order. */
  get offered(): readonly EquipmentOffer[] {
    const { picks, plant = [] } = this.#reach;
    const { pickable } = picks.filter;
    const { elements } = picks.known;

    const standing = (kind: EquipmentKind, device: number) =>
      elements.some((element) => element.kind === kind && element.device === device);

    const offers = (kind: EquipmentKind, device: number, kinds: readonly EquipmentKind[]) =>
      kinds.includes(kind) && pickable.includes(kind) && !standing(kind, device);

    return plant.flatMap(({ id: device, name, kinds }) =>
      EQUIPMENT_KINDS.flatMap((kind) =>
        offers(kind, device, kinds)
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

  offers(equipping: Equipping): boolean {
    return this.offered.some(({ action }) => action === equipping);
  }

  /** Hangs what `equipping` names in the first free place on a building's walls, the buildings
   * in their order; the last refusal is told where none has room. */
  add(equipping: Equipping): void {
    const { engine, picks, stepped } = this.#reach;
    const offer = this.offered.find(({ action }) => action === equipping);

    if (offer === undefined) return;

    const { kind, device } = offer;
    const buildings = picks.known.elements.filter((element) => element.kind === "part");
    const ons = [...new Set(buildings.map(({ building }) => building))];
    let answer: Answer | Refused | undefined;

    for (const on of ons) {
      answer = engine.apply({
        op: "add",
        object: { kind: "equipment", equipment: kind, device },
        place: { on },
      });

      if (!("refused" in answer)) break;
    }

    if (answer === undefined || !stepped(answer) || "refused" in answer) return;

    picks.take(answer.created.map((id) => ({ id, kind })));
  }
}
