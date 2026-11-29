// What the add lists and a right click offer to add (ADR 35 *Ready shapes*, *Openings*, #928,
// #945): ready roofs and dormers, and openings. Each is one undo step, and what it made is
// selected.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Engine, Id, Operation, Ray, Refused } from "@sunreye/scene";
import { add, addable, isAdding, wallsOf, type Adding } from "./adding.ts";
import type { Menu } from "./menu.ts";
import type { Picks } from "./picks.ts";
import { isReady, madeBy, Readies, slopedOf, type Ready } from "./ready.ts";
import { addChimney, chimneyAddable, faceOf, isAddingChimney } from "./roof-adding.ts";
import type { AddingChimney } from "./roof-adding.ts";

/** What is added from a list or a menu: a ready shape, an opening or a roof chimney. */
export type Offered = Ready | Adding | AddingChimney;

export const isOffered = (action: string): action is Offered =>
  isReady(action) || isAdding(action) || isAddingChimney(action);

export interface Offering {
  readonly engine: Readonly<Engine>;
  readonly picks: Picks;
  /** A step's answer, told to the controller; answers whether it was taken. */
  readonly stepped: (result: Answer | Refused) => boolean;
}

export class Offers {
  readonly #reach: Offering;
  readonly #ready: Readies;

  constructor(reach: Offering) {
    this.#reach = reach;
    this.#ready = new Readies({ engine: reach.engine, known: reach.picks.known });
  }

  /** The add list offers the ready dormers: one sloped roof face is selected. */
  get dormers(): boolean {
    return this.#sloped !== undefined;
  }

  /** The add list offers the openings: the filter picks them and a wall stands. */
  get openings(): boolean {
    return wallsOf(this.#reach) !== undefined;
  }

  /** The add list offers a chimney: the filter picks roof items and a face is selected. */
  get chimneys(): boolean {
    return faceOf(this.#reach) !== undefined;
  }

  offers(offered: Offered): boolean {
    const { shown } = this.#reach.picks;

    if (isAddingChimney(offered)) return shown.faceSpot !== undefined || this.chimneys;

    return isReady(offered)
      ? this.#ready.offers(offered, shown.menu !== undefined, this.#sloped)
      : shown.wallSpot !== undefined || this.openings;
  }

  /** Adds what `offered` names, chosen from the `menu` or from an add list. */
  act(offered: Offered, menu?: Menu): void {
    if (isReady(offered))
      this.place(this.#ready.operationOf(offered, menu !== undefined, this.#sloped));
    else if (isAddingChimney(offered)) addChimney(menu, this.#reach);
    else add(offered, menu, this.#reach);
  }

  /** What a right click along `ray` offers to add: ready dormers on a sloped roof face where
   * parts are picked, ready roofs on empty ground where the filter draws, openings on a wall. */
  menu(ray: Ray): readonly { readonly action: Offered }[] {
    const hit = this.#reach.engine.pick(ray);
    const struck = hit instanceof Object && !("refused" in hit) ? hit : undefined;

    return [
      ...this.#ready.menu(struck, ray, this.#reach.picks.filter),
      ...addable(struck, this.#reach),
      ...chimneyAddable(struck, this.#reach),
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
