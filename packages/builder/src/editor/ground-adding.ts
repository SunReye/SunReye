// Adding what stands on the ground (ADR 35 *Obstacles*, *Surroundings*, *Car places*, ADR 31 *A
// face spot and a ground spot*, #950, #951): a box, a cylinder, a broadleaf, a conifer, a hedge, a
// ground surface, a fence or a car place from the ground's menu, its middle at the ground spot, or
// from the add list, on the free ground nearest the screen's middle, each in its kind's usual
// size. The ground spot is on the ground or on what lies flat on it. The engine says where one is
// refused; the new one is picked.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { AddedObject, AddedObstacle, Answer, Engine, Hit, Ray, Refused } from "@sunreye/scene";
import { onGround } from "./camera.ts";
import type { Filter, GROUND } from "./filter.ts";
import type { DrawingMode, Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";
import type { Flat } from "./sizing.ts";

const OBSTACLES = {
  "add.box": { kind: "box" },
  "add.cylinder": { kind: "cylinder" },
  "add.broadleaf": { kind: "tree", crown: "broadleaf" },
  "add.conifer": { kind: "tree", crown: "conifer" },
  "add.hedge": { kind: "hedge" },
} as const satisfies Record<string, AddedObstacle>;

/** What lies on the ground beside the obstacles, by its kind. */
const LYING = {
  "add.groundSurface": "groundSurface",
  "add.fence": "fence",
  "add.carPlace": "carPlace",
} as const satisfies Record<string, (typeof GROUND)[number]>;

/** A rack field on the ground (ADR 35 *Racks*, #990): it stands, a roof rack's recipe on level
 * ground, picked as the ground item it is. */
const GROUND_RACK = "add.groundRackField";

/** What stands on the ground, asked for from the menu or the add list. */
export type Grounding = keyof typeof OBSTACLES | keyof typeof LYING | typeof GROUND_RACK;

/** The obstacles by what each asks for, in the lists' and the menu's order. */
export const OBSTACLE_ACTIONS = [
  "add.box",
  "add.cylinder",
  "add.broadleaf",
  "add.conifer",
  "add.hedge",
] as const satisfies Grounding[];

/** The surroundings, car places and rack fields, after them. */
export const SURROUNDING_ACTIONS = [
  "add.groundSurface",
  "add.fence",
  "add.carPlace",
  GROUND_RACK,
] as const satisfies Grounding[];

export const GROUND_ACTIONS: readonly Grounding[] = [...OBSTACLE_ACTIONS, ...SURROUNDING_ACTIONS];

export const isGrounding = (action: string): action is Grounding =>
  action in OBSTACLES || action in LYING || action === GROUND_RACK;

const isLying = (grounding: Grounding): grounding is keyof typeof LYING => grounding in LYING;

/** A rack field stands, not lies, and is picked as a ground rack field. */
const RACK: readonly [AddedObject, (typeof GROUND)[number]] = [
  { kind: "rackField" },
  "groundRackField",
];

/** What `grounding` adds, and the kind it is picked as. */
function objectOf(grounding: Grounding): readonly [AddedObject, (typeof GROUND)[number]] {
  if (grounding === GROUND_RACK) return RACK;

  if (isLying(grounding)) {
    const kind = LYING[grounding];

    return [{ kind }, kind];
  }

  return [{ kind: "obstacle", obstacle: OBSTACLES[grounding] }, "obstacle"];
}

/** What lies flat on the ground: a right click on it strikes the ground spot too. */
export const FLAT = new Set<string>(["groundSurface", "carPlace"]);

/** The drawing tools the ground's menu starts, in its Zeichnen submenu: Gebäude zeichnen, Freies
 * Dach zeichnen (Line, which offers Roof from lines in its own menu) and Zaun. */
export const DRAWING_ACTIONS = [
  "rectangle",
  "line",
  "fence",
] as const satisfies readonly DrawingMode[];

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

  /** The filter picks what stands on the ground: the add list offers it. */
  get offered(): boolean {
    return this.#items.length > 0;
  }

  /** What the add list and the ground's menu offer: each the filter picks. */
  get #items(): readonly { readonly action: Grounding }[] {
    const { pickable } = this.#reach.picks.filter;

    return GROUND_ACTIONS.flatMap((action) =>
      pickable.includes(objectOf(action)[1]) ? [{ action }] : [],
    );
  }

  /** What a right click along `ray` that `struck` what it did offers: on empty ground, or on what
   * lies flat on it, each the filter picks, at the ground spot; all of them where `crossing`, a
   * host with levels, which goes to the level that owns them. */
  menu(
    struck: Hit | undefined,
    ray: Ray,
    crossing: boolean,
  ): readonly { readonly action: Grounding }[] {
    const ground = struck === undefined || FLAT.has(struck.kind);

    this.#spot = ground && (crossing || this.offered) ? onGround(ray) : undefined;

    if (this.#spot === undefined) return [];

    return crossing ? GROUND_ACTIONS.map((action) => ({ action })) : this.#items;
  }

  /** What a right click along `ray` that `struck` what it did offers to draw: on empty ground or
   * what lies flat on it, each tool the filter offers, or every one where `crossing`, a host with
   * levels, which goes to the level that owns them. */
  drawable(
    struck: Hit | undefined,
    ray: Ray,
    { modes }: Readonly<Filter>,
    crossing: boolean,
  ): readonly { readonly action: DrawingMode }[] {
    const ground = (struck === undefined || FLAT.has(struck.kind)) && onGround(ray) !== undefined;

    if (!ground) return [];

    return DRAWING_ACTIONS.flatMap((action) =>
      crossing || modes.includes(action) ? [{ action }] : [],
    );
  }

  /** Whether `grounding` is offered: from the open menu at its ground spot, or from the list. */
  offers(menu: boolean): boolean {
    return menu ? this.#spot !== undefined || this.offered : this.offered;
  }

  /** Adds what `grounding` names: chosen from `menu`, its middle at the ground spot, where one
   * refused is not added and the menu says why in its place; else on the free ground nearest the
   * screen's middle. */
  add(grounding: Grounding, menu: Menu | undefined): void {
    const { engine, picks, stepped, middle } = this.#reach;
    const ground = menu === undefined ? middle() : this.#spot;

    if (ground === undefined || !this.offered) return;

    const [object, kind] = objectOf(grounding);
    // From the list, the free ground nearest the screen's middle: not inside a house there.
    const place = menu === undefined ? { near: ground } : { ground };
    const answer = engine.apply({ op: "add", object, place });

    const taken = stepped(answer);

    if ("refused" in answer) {
      if (menu !== undefined) picks.open(menu.at, refusedIn(menu, grounding, answer));
    } else if (taken) {
      // The new item's own id comes first, before a fence's points and lines.
      const [id] = answer.created;

      if (id !== undefined) picks.take([{ id, kind }]);
    }
  }
}

/** The items of `menu` with why `grounding` was refused in its place. */
const refusedIn = ({ items }: Menu, grounding: Grounding, { refused }: Refused): Menu["items"] =>
  items.map((item) =>
    item.action === grounding ? { action: grounding, why: refused.code } : item,
  );
