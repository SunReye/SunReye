// Navigation ahead of the mode (ADR 32 *Navigation*, ADR 35 *Touch*): the middle button and a
// drag with Space held pan, two fingers pan and zoom, in every mode. A second finger takes the
// gesture the first began back from the mode. What is not taken here is the mode's.
import type { Pixel } from "./camera.ts";
import type { Pointed } from "./tool.ts";

/** What the hands do to a canvas's camera. */
export interface Steer {
  /** Moves the camera across its view so the scene follows `by` pixels. */
  readonly pan: (by: Pixel) => void;
  /** Two fingers moved from `from` to `to`: pans by their middle, zooms by their spread. */
  readonly pinch: (from: readonly [Pixel, Pixel], to: readonly [Pixel, Pixel]) => void;
}

/** What the hands made of a pointer. */
export interface Taken {
  /** It navigated: the mode is not told. */
  readonly taken: boolean;
  /** The pointer whose gesture the mode must give up: a second finger came down. */
  readonly dropped?: number;
}

const LEFT: Taken = { taken: false };
const TAKEN: Taken = { taken: true };

const by = (from: Pixel, to: Pixel): Pixel => [to[0] - from[0], to[1] - from[1]];

export class Hands {
  #space = false;
  /** The pointers that pan, by id, where each was last seen. */
  readonly #panning = new Map<number, Pixel>();
  /** The fingers down, by id, where each was last seen. */
  readonly #fingers = new Map<number, Pixel>();
  /** Two fingers came down: the fingers navigate until all are lifted. */
  #pinching = false;

  /** Space pressed or let go. */
  space(held: boolean): void {
    this.#space = held;
  }

  pointer(input: Pointed, steer: Steer): Taken {
    if (input.kind === "touch") return this.#finger(input, steer);

    const { phase, id, button, pixel } = input;
    const from = this.#panning.get(id);

    if (phase === "down") {
      if (button !== 1 && !(button === 0 && this.#space)) return LEFT;

      this.#panning.set(id, pixel);

      return TAKEN;
    }

    if (from === undefined) return LEFT;

    if (phase === "move") {
      steer.pan(by(from, pixel));
      this.#panning.set(id, pixel);
    } else this.#panning.delete(id);

    return TAKEN;
  }

  #finger({ phase, id, pixel }: Pointed, steer: Steer): Taken {
    if (phase === "down") return this.#landed(id, pixel);

    if (phase !== "move" || !this.#fingers.has(id)) {
      this.#fingers.delete(id);

      return this.#lifted();
    }

    const before = [...this.#fingers.values()];

    this.#fingers.set(id, pixel);

    if (!this.#pinching) return LEFT;

    moved(before, [...this.#fingers.values()], steer);

    return TAKEN;
  }

  /** A finger down: the second begins a pinch and takes the first's gesture from the mode. */
  #landed(id: number, pixel: Pixel): Taken {
    this.#fingers.set(id, pixel);

    if (this.#pinching) return TAKEN;

    if (this.#fingers.size < 2) return LEFT;

    this.#pinching = true;

    const [first] = this.#fingers.keys();

    return first === undefined ? TAKEN : { taken: true, dropped: first };
  }

  /** A finger lifted: the pinch ends once the last is. */
  #lifted(): Taken {
    const taken = this.#pinching ? TAKEN : LEFT;

    if (this.#fingers.size === 0) this.#pinching = false;

    return taken;
  }
}

/** Fingers of a pinch moved from `before` to `after`: two pinch, one left of them pans. */
function moved(before: readonly Pixel[], after: readonly Pixel[], steer: Steer): void {
  const [a, b] = before;
  const [c, d] = after;

  if (a === undefined || c === undefined) return;

  if (b !== undefined && d !== undefined) steer.pinch([a, b], [c, d]);
  else steer.pan(by(a, c));
}
