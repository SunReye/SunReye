// The left button's double click (ADR 31 *Modes*, #925): two clicks on one place within the time
// a double click takes. Judged on the editor's clock, so a test holds the time. A click with a
// modifier held adds or takes out, and is none.
import type { Pixel } from "./camera.ts";
import { Button, still, type Modifiers, type Pointed } from "./mode.ts";

/** Milliseconds from one click to the next of a double click. */
const DOUBLE = 400;

/** A click that adds to the selection or takes out of it. */
const adding = ({ shift, ctrl, meta }: Modifiers): boolean => shift || ctrl || meta;

export class Clicks {
  readonly #now: () => number;
  readonly #left = new Button();
  /** The last click, until a second one follows it or another kind of click comes. */
  #last: { readonly at: Pixel; readonly time: number } | undefined;

  constructor(now: () => number) {
    this.#now = now;
  }

  /** Answers whether `pointed` lets go of the second click of a double click. A press that
   * began a drag, one `dragging`, is on a handle and no click. */
  doubled(pointed: Readonly<Pointed>, dragging: boolean): boolean {
    if (dragging || !this.#left.clicked(pointed)) return false;

    const first = adding(pointed.modifiers) ? undefined : { at: pointed.pixel, time: this.#now() };
    const second = first !== undefined && this.#follows(first);

    this.#last = second ? undefined : first;

    return second;
  }

  /** Whether `click` comes soon enough after the last one, on its place. */
  #follows({ at, time }: { readonly at: Pixel; readonly time: number }): boolean {
    const last = this.#last;

    return last !== undefined && time - last.time <= DOUBLE && still(last.at, at);
  }
}
