// Adding equipment objects (ADR 34, #977, #979, #981): the plant's devices the host hands over,
// each with the kinds it is, and "+" on the Equipment level, which hangs one for a device of a
// kind that has no object yet in the first free place on a wall: the buildings' walls in their
// order, and where none has room the free ground nearest the screen's middle; or a wall's menu, at
// its wall spot (`equipment-spot.ts`), or in a filter that picks equipment the ground's menu, at
// its ground spot. The new one is picked, on the Equipment level where the filter in force picks
// no equipment. A kind joins by
// `DEVICE_KINDS`, in `filter.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedPlace, Answer, Engine, Flat, Hit, Ray } from "@sunreye/scene";
import type { DeviceEquipmentKind as EquipmentKind } from "@sunreye/scene";
import type { Refused } from "@sunreye/scene";
import { onGround } from "./camera.ts";
import { DEVICE_KINDS } from "./filter.ts";
import { FLAT } from "./ground-adding.ts";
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

const EQUIPPING = new RegExp(`^add\\.(${DEVICE_KINDS.join("|")})\\.(\\d+)$`, "u");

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
  /** The ground under the screen's middle; none where the camera sees no ground there. */
  readonly middle: () => Flat | undefined;
  /** Puts the Equipment level in force, whose filter picks every kind; none where the editor has
   * no levels. */
  readonly equipping?: (() => void) | undefined;
}

export class EquipmentAdds {
  readonly #reach: Equipments;
  /** Where the menu's right click struck the ground, held while the menu is open. */
  #ground: Flat | undefined;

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
      DEVICE_KINDS.flatMap((kind) =>
        kinds.includes(kind) && !standing(kind, device)
          ? [{ action: `add.${kind}.${device}` as const, kind, device, name }]
          : [],
      ),
    );
  }

  /** The filter picks a kind of equipment object. */
  get picked(): boolean {
    const { pickable } = this.#reach.picks.filter;

    return DEVICE_KINDS.some((kind) => pickable.includes(kind));
  }

  /** What a right click along `ray` that struck `hit` offers: at a wall spot, or, where the
   * filter picks equipment or `crossing`, a host with levels, on empty ground or what lies flat on
   * it, at the ground spot. */
  menu(hit: Hit | undefined, ray: Ray, crossing: boolean): ReturnType<typeof spotMenu> {
    const ground = (hit === undefined || FLAT.has(hit.kind)) && (this.picked || crossing);

    this.#ground = ground ? onGround(ray) : undefined;

    if (this.#ground === undefined) return spotMenu(hit, this.#left, this.picked);

    return (crossing ? this.#left : this.offered).length > 0
      ? [{ action: ADD_EQUIPMENT }]
      : [{ action: ADD_EQUIPMENT, why: "no_device" }];
  }

  /** The place the open menu's spot gives: its wall spot's, or its ground spot's. */
  #spot(menu: boolean): AddedPlace | undefined {
    const { wallSpot } = this.#reach.picks.shown;

    if (!menu) return undefined;

    if (wallSpot !== undefined) return { spot: wallSpot };

    return this.#ground === undefined ? undefined : { ground: this.#ground };
  }

  /** Whether `equipment` is offered: from the open menu at its spot, or from the list. */
  offers(equipment: Equipment, menu: boolean): boolean {
    const spot = this.#spot(menu) !== undefined;

    if (equipment === ADD_EQUIPMENT) return spot && this.#left.length > 0;

    return (spot ? this.#left : this.offered).some(({ action }) => action === equipment);
  }

  /** Adds what `equipment` names: chosen from `menu`, at its wall or ground spot, a second menu
   * choosing the device where several are left; else in the first free place on a wall, or the
   * free ground nearest the screen's middle where no wall has room. */
  add(equipment: Equipment, menu: Menu | undefined): void {
    const spot = this.#spot(menu !== undefined);
    // A ground spot's menu listed them whatever the filter; it went to the equipment level.
    const left = spot === undefined ? this.offered : this.#left;

    if (menu !== undefined && spot !== undefined && equipment === ADD_EQUIPMENT) {
      this.#chosenFrom(left, spot, menu, equipment);

      return;
    }

    const offer = left.find(({ action }) => action === equipment);

    if (offer !== undefined)
      this.#hang(offer, spot === undefined ? this.#walls : [spot], menu, equipment);
  }

  /** The one device left is hung at `spot`; where several are, a second menu chooses. */
  #chosenFrom(
    left: readonly EquipmentOffer[],
    spot: AddedPlace,
    menu: Menu,
    equipment: Equipment,
  ): void {
    const [only, ...more] = left;

    if (only !== undefined && more.length === 0) this.#hang(only, [spot], menu, equipment);
    else this.#reach.picks.open(menu.at, chooser(left));
  }

  /** The first place on a building's walls, the buildings in their order, then the free ground
   * nearest the screen's middle. */
  get #walls(): readonly AddedPlace[] {
    const parts = this.#reach.picks.known.elements.filter((element) => element.kind === "part");
    const near = this.#reach.middle();
    const walls = [...new Set(parts.map(({ building }) => building))].map((on) => ({ on }));

    return near === undefined ? walls : [...walls, { near }];
  }

  /** Hangs `offer` at the first of `places` that takes it; the last refusal is told, in `menu`
   * in place of `chosen` where it was chosen from one. */
  #hang(
    offer: EquipmentOffer,
    places: readonly AddedPlace[],
    menu: Menu | undefined,
    chosen: Equipment,
  ): void {
    const { picks, stepped } = this.#reach;
    const answer = this.#tried(offer, places);

    if (answer === undefined) return;

    const taken = stepped(answer);

    if ("refused" in answer) {
      if (menu !== undefined) picks.open(menu.at, refusedIn(menu, chosen, answer.refused.code));

      return;
    }

    if (!taken) return;

    // Added where the filter picks no equipment, as from Dach's wall menu: the Equipment level
    // takes over, so that the new one is picked.
    if (!picks.filter.pickable.includes(offer.kind)) this.#reach.equipping?.();

    if (picks.filter.pickable.includes(offer.kind))
      picks.take(answer.created.map((id) => ({ id, kind: offer.kind })));
  }

  /** The engine's answer at the first of `places` that takes `offer`, else the last refusal. */
  #tried(
    { kind, device }: EquipmentOffer,
    places: readonly AddedPlace[],
  ): Answer | Refused | undefined {
    let answer: Answer | Refused | undefined;

    for (const place of places) {
      if ("near" in place && elsewhere(answer)) break;

      answer = this.#reach.engine.apply({
        op: "add",
        object: { kind: "equipment", equipment: kind, device },
        place,
      });

      if (!("refused" in answer)) break;
    }

    return answer;
  }
}

/** The ground only where no wall had room: any other refusal of a wall stands. */
function elsewhere(answer: Answer | Refused | undefined): boolean {
  return answer !== undefined && "refused" in answer && answer.refused.code !== "no_room";
}

/** Whether an add list shows the equipment objects: where any is offered, and always on the
 * Equipment level, to say when no device is left (#982). */
export const listsEquipment = (view: {
  readonly equipment: readonly EquipmentOffer[];
  readonly level?: string | undefined;
}): boolean => view.equipment.length > 0 || view.level === "equipment";
