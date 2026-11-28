// Places held on a canvas (#908 *Labels*, #942): the label layer's rows keep still through a
// small move. Ported from the dashboard's chips.

/** Pixels a place may move on screen before what is laid from it follows. */
const FOLLOW = 16;

/**
 * Values that follow their targets only once those leave a band around them: a label keeps its
 * place through a small move, and never flips between two orders.
 */
export class Steady {
  readonly #held = new Map<string, number>();

  follow(key: string, target: number): number {
    const held = this.#held.get(key) ?? target;
    const next = Math.max(target - FOLLOW, Math.min(target + FOLLOW, held));

    this.#held.set(key, next);

    return next;
  }
}
