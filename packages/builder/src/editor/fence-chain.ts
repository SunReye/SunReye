// A fence drawn as a chain (ADR 31 *A fence*, #951): a drawing tool as Line, on the ground. The
// second click adds the fence through the first two, each click after it draws it on to a new
// last point, each one undo step, snapped to what is there. Esc, or a click on the last point,
// ends the chain and picks the fence; the next click starts another.
import type { Flat, Id } from "@sunreye/scene";
import { GROUND, penned } from "./pen.ts";
import type { Snapped } from "./snap.ts";
import { type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

/** The chain under way: its last point, and the fence once its second click added it. */
interface Chain {
  readonly from: Flat;
  readonly fence?: Id;
}

/** Within a millimetre: a click on the chain's last point lands on it only as nearly as the ray
 * falls. */
const same = (a: Flat, b: Flat): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3;

/** The fence's first two points from its first click to its second: their middle is its place. */
function added([from, to]: readonly [Flat, Flat]) {
  const middle: Flat = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const round = ([x, z]: Flat): Flat => [x - middle[0], z - middle[1]];

  return {
    op: "add",
    object: { kind: "fence", points: [round(from), round(to)] },
    place: { ground: middle },
  } as const;
}

/** What waits: a chain's first point, or its next. */
const waitsOf = (chain?: Chain): Shown => ({ waits: chain ? "onward" : "point" });

class FenceChain implements ChosenMode {
  #chain: Chain | undefined;
  /** The pointer that went down. */
  #held: number | undefined;
  #shown: Shown = waitsOf();

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    const { phase, id, button } = input;

    if (phase === "down") this.#held = button === 0 ? id : this.#held;
    else if (phase === "move") this.#moved(input, desk);
    else {
      const clicked = phase === "up" && this.#held === id;

      this.#held = undefined;

      if (clicked) this.#clicked(input, desk);

      this.#shown = waitsOf(this.#chain);
    }
  }

  /** Where `input` points on the ground, snapped from the chain's last point unless Alt is held. */
  #pointed({ ray, modifiers }: Pointed, desk: Desk): Snapped | undefined {
    const from = this.#chain?.from;

    return penned(ray, GROUND, desk, { off: modifiers.alt, ...(from && { from }) });
  }

  /** The chain follows the pointer, and the snap that caught is named. */
  #moved(input: Pointed, desk: Desk): void {
    const at = this.#pointed(input, desk);
    const chain = this.#chain;

    if (at === undefined || (chain === undefined && at.name === undefined)) {
      this.#shown = waitsOf(chain);

      return;
    }

    this.#shown = {
      ...waitsOf(chain),
      ...(chain && {
        line: { from: [chain.from[0], 0, chain.from[1]], to: [at.place[0], 0, at.place[1]] },
      }),
      ...(at.name && { snap: { at: input.pixel, name: at.name } }),
    };
  }

  /** Esc ends the chain under way, its fence picked. */
  escape(desk: Desk): boolean {
    const chain = this.#chain;

    this.#ended(desk);

    return chain !== undefined;
  }

  /** Another step was taken: the chain is no longer the last one's. */
  forget(): void {
    this.#chain = undefined;
    this.#shown = waitsOf();
  }

  #clicked(input: Pointed, desk: Desk): void {
    const at = this.#pointed(input, desk);
    const chain = this.#chain;

    if (at === undefined) return;

    if (chain === undefined) this.#chain = { from: at.place };
    else if (same(at.place, chain.from)) this.#ended(desk);
    else this.#drawn(chain, at.place, desk);
  }

  /** The fence added through the first two clicks, or drawn on to `place`, one step; refused,
   * the chain stays. */
  #drawn(chain: Chain, place: Flat, desk: Desk): void {
    const { fence } = chain;

    const answer = desk.steps.answer(
      fence === undefined ? added([chain.from, place]) : { op: "extendFence", fence, to: place },
    );

    const drawn = fence ?? answer?.created[0];

    if (drawn !== undefined) this.#chain = { from: place, fence: drawn };
  }

  /** Ends the chain: its fence, where it has one, is picked. */
  #ended(desk: Desk): void {
    const fence = this.#chain?.fence;

    this.#chain = undefined;
    this.#shown = waitsOf();

    if (fence !== undefined) desk.take([{ id: fence, kind: "fence" }]);
  }
}

export const fenceChain = (): ChosenMode => new FenceChain();
