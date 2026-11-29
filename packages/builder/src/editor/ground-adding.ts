// Adding what stands on the ground (ADR 35 *Obstacles*, ADR 31 *A face spot and a ground spot*,
// #950): a box, a cylinder, a broadleaf, a conifer or a hedge from the ground's menu, its middle at
// the ground spot, or from the add list, under the screen's middle, each in its kind's usual size.
// The engine says where one is refused; the new one is picked.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedObstacle, Answer, Engine, Hit, Ray, Refused } from "@sunreye/scene";
import { onGround } from "./camera.ts";
import type { Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";
import type { Flat } from "./sizing.ts";

const OBSTACLES = {
  "add.box": { kind: "box" },
  "add.cylinder": { kind: "cylinder" },
  "add.broadleaf": { kind: "tree", crown: "broadleaf" },
  "add.conifer": { kind: "tree", crown: "conifer" },
  "add.hedge": { kind: "hedge" },
} as const satisfies Record<string, AddedObstacle>;

/** What stands on the ground, asked for from the menu or the add list. */
export type Grounding = keyof typeof OBSTACLES;

/** By what each asks for, in the lists' and the menu's order. */
export const GROUND_ACTIONS: readonly Grounding[] = [
  "add.box",
  "add.cylinder",
  "add.broadleaf",
  "add.conifer",
  "add.hedge",
];

const GROUND_ITEMS = GROUND_ACTIONS.map((action) => ({ action }));

export const isGrounding = (action: string): action is Grounding => action in OBSTACLES;

export interface Grounds {
  readonly engine: Pick<Engine, "apply">;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
  /** The ground under the screen's middle; none where the camera sees no ground there. */
  readonly middle: () => Flat | undefined;
}

export class Ground {
  readonly #reach: Grounds;
  /** Where the menu's right click struck the ground, held while the menu is open. */
  #spot: Flat | undefined;

  constructor(reach: Grounds) {
    this.#reach = reach;
  }

  /** The filter picks obstacles: the add list offers them. */
  get offered(): boolean {
    return this.#reach.picks.filter.pickable.includes("obstacle");
  }

  /** What a right click along `ray` that `struck` what it did offers: on empty ground, where the
   * filter picks obstacles, each of them, at the ground spot. */
  menu(struck: Hit | undefined, ray: Ray): readonly { readonly action: Grounding }[] {
    this.#spot = struck === undefined && this.offered ? onGround(ray) : undefined;

    return this.#spot === undefined ? [] : GROUND_ITEMS;
  }

  /** Whether `grounding` is offered: from the open menu at its ground spot, or from the list. */
  offers(menu: boolean): boolean {
    return menu ? this.#spot !== undefined || this.offered : this.offered;
  }

  /** Adds what `grounding` names: chosen from `menu`, its middle at the ground spot, where one
   * refused is not added and the menu says why in its place; else under the screen's middle. */
  add(grounding: Grounding, menu: Menu | undefined): void {
    const { engine, picks, stepped, middle } = this.#reach;
    const ground = menu === undefined ? middle() : this.#spot;

    if (ground === undefined || !this.offered) return;

    const answer = engine.apply({
      op: "add",
      object: { kind: "obstacle", obstacle: OBSTACLES[grounding] },
      place: { ground },
    });

    const taken = stepped(answer);

    if ("refused" in answer) {
      if (menu !== undefined) picks.open(menu.at, refusedIn(menu, grounding, answer));
    } else if (taken) picks.take(answer.created.map((id) => ({ id, kind: "obstacle" })));
  }
}

/** The items of `menu` with why `grounding` was refused in its place. */
const refusedIn = ({ items }: Menu, grounding: Grounding, { refused }: Refused): Menu["items"] =>
  items.map((item) =>
    item.action === grounding ? { action: grounding, why: refused.code } : item,
  );
