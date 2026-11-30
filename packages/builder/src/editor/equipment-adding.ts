// Adding equipment objects (ADR 34, #977, #981): the plant's devices the host hands over, each
// with the kinds it is, and "+" on the Equipment level, which hangs one for a device of a kind
// that has no object yet in the first free place on a wall: the buildings' walls in their order;
// where no wall has room, on the free ground nearest the screen's middle. In a filter that picks
// equipment the ground's menu adds one at the ground spot, a second menu choosing the device
// where several have none. The new one is picked. A kind joins by `EQUIPMENT_KINDS`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type {
  AddedPlace,
  Answer,
  Engine,
  EquipmentKind,
  Flat,
  Hit,
  Ray,
  Refused,
} from "@sunreye/scene";
import { onGround } from "./camera.ts";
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

export const isEquipping = (action: string): action is Equipping => EQUIPPING.test(action);

/** The ground menu's add, which chooses the device in a second menu where it must. */
export const EQUIP = "add.equipment";

/** What lies flat on the ground: a right click on it strikes the ground spot too. */
const FLAT = new Set<string>(["groundSurface", "carPlace"]);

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
  /** The ground under the screen's middle; none where the camera sees no ground there. */
  readonly middle: () => Flat | undefined;
}

export class EquipmentAdds {
  readonly #reach: Equipments;
  /** Where the menu's right click struck the ground, held while the menu is open. */
  #spot: Flat | undefined;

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

  /** What a right click along `ray` that `struck` what it did offers: on empty ground, or on what
   * lies flat on it, an equipment object at the ground spot where the filter picks one; with no
   * device left to place it says so rather than opening empty. */
  menu(
    struck: Hit | undefined,
    ray: Ray,
  ): readonly { readonly action: typeof EQUIP; readonly why?: "no_device" }[] {
    const ground = struck === undefined || FLAT.has(struck.kind);

    this.#spot = ground && this.picked ? onGround(ray) : undefined;

    if (this.#spot === undefined) return [];

    return this.offered.length > 0 ? [{ action: EQUIP }] : [{ action: EQUIP, why: "no_device" }];
  }

  /** The ground menu's add chosen from `menu`: the one device's object at once, else a second
   * menu of the devices. */
  choose(menu: Menu): void {
    const offered = this.offered;
    const [only] = offered;

    if (offered.length === 1 && only !== undefined) this.add(only.action, menu);
    else
      this.#reach.picks.open(
        menu.at,
        offered.map(({ action, name }) => ({ action, name })),
      );
  }

  /** Adds what `equipping` names: chosen from a ground menu, at its spot, where one refused is
   * not added and the menu says why in its place; else as "+" does. */
  add(equipping: Equipping, menu?: Menu): void {
    const offer = this.offered.find(({ action }) => action === equipping);

    if (offer === undefined) return;

    const spot = menu === undefined ? undefined : this.#spot;
    const answer = spot === undefined ? this.#hung(offer) : this.#added(offer, { ground: spot });

    this.#told(answer, offer, menu);
  }

  /** `offer` in the first free place on a building's walls, the buildings in their order; where
   * none has room, or none stands, on the free ground nearest the screen's middle. */
  #hung(offer: EquipmentOffer): Answer | Refused | undefined {
    const { picks, middle } = this.#reach;
    const buildings = picks.known.elements.filter((element) => element.kind === "part");
    const ons = [...new Set(buildings.map(({ building }) => building))];
    let answer: Answer | Refused | undefined;

    for (const on of ons) {
      answer = this.#added(offer, { on });

      if (!("refused" in answer)) return answer;
    }

    const near = middle();

    const roomless =
      answer === undefined || ("refused" in answer && answer.refused.code === "no_room");

    return roomless && near !== undefined ? this.#added(offer, { near }) : answer;
  }

  #added({ kind, device }: EquipmentOffer, place: AddedPlace): Answer | Refused {
    const object = { kind: "equipment", equipment: kind, device } as const;

    return this.#reach.engine.apply({ op: "add", object, place });
  }

  /** Tells the controller `answer` and picks what it made; a refusal from `menu` is said in the
   * chosen item's place. */
  #told(answer: Answer | Refused | undefined, offer: EquipmentOffer, menu?: Menu): void {
    const { picks, stepped } = this.#reach;

    if (answer === undefined) return;

    const taken = stepped(answer);

    if ("refused" in answer) {
      if (menu !== undefined)
        picks.open(
          menu.at,
          menu.items.map((item) =>
            item.action === offer.action ? { ...item, why: answer.refused.code } : item,
          ),
        );
    } else if (taken) picks.take(answer.created.map((id) => ({ id, kind: offer.kind })));
  }
}
