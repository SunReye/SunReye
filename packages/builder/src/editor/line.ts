// Line (ADR 31 *Drawing*, ADR 35 *Tracing*): a drawing tool. Each click after the first draws a
// line from the last, one undo step, snapped to what is there; the mode owns its drag. A chain
// that ends unclosed stays as a drawing: a chain started on its last point goes on with it, and
// Delete takes it out (ADR 31, amended 2026-12-02).
import type { Flat } from "@sunreye/scene";
import type { Pixel, Vec3 } from "./camera.ts";
import { levelOf, penned, type Level } from "./pen.ts";
import type { Item } from "./menu.ts";
import type { Snapped } from "./snap.ts";
import { type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

/** The chain under way: what it is drawn on and its last point. */
interface Chain {
  readonly level: Level;
  readonly from: Flat;
}

const same = (a: Flat, b: Flat): boolean => a[0] === b[0] && a[1] === b[1];

/** The line from the chain's last point to where the pointer snapped. */
function lineOf({ level, from }: Chain, { place }: Snapped): NonNullable<Shown["line"]> {
  const to: Vec3 = [place[0], level.height, place[1]];

  return { from: [from[0], level.height, from[1]], to };
}

/** What waits: a chain's first point, or its next. */
const waitsOf = (chain?: Chain): Shown => ({ waits: chain ? "onward" : "point" });

/** What shows: what the chain waits for, the line from its last point to the pointer, and the snap
 * that caught. */
function shownOf(chain: Chain | undefined, at: Snapped | undefined, pixel: Pixel): Shown {
  if (at === undefined || (chain === undefined && at.name === undefined)) return waitsOf(chain);

  return {
    ...waitsOf(chain),
    ...(chain && { line: lineOf(chain, at) }),
    ...(at.name && { snap: { at: pixel, name: at.name } }),
  };
}

class Line implements ChosenMode {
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

  /** The chain follows the pointer, and the snap that caught is named. */
  #moved(input: Pointed, desk: Desk): void {
    this.#shown = shownOf(
      this.#chain,
      this.#pointed(input, this.#levelAt(input, desk), desk),
      input.pixel,
    );
  }

  /** The chain's level, or where one started at `input` would be drawn. */
  #levelAt({ ray }: Pointed, desk: Desk): Level {
    return this.#chain?.level ?? levelOf(ray, desk);
  }

  /** Where `input` points on `level`, snapped from the chain's last point unless Alt is held. */
  #pointed({ ray, modifiers }: Pointed, level: Level, desk: Desk): Snapped | undefined {
    const from = this.#chain?.from;

    return penned(ray, level, desk, { off: modifiers.alt, ...(from && { from }) });
  }

  /** Esc ends the chain under way. */
  escape(): boolean {
    const chain = this.#chain;

    this.#chain = undefined;
    this.#shown = waitsOf();

    return chain !== undefined;
  }

  /** A right click offers the roof of the lines drawn: Roof from lines, which a phone has no key
   * for. */
  context(): readonly Item[] {
    return [{ action: "roofFromLines" }];
  }

  /** Another step was taken: the chain is no longer the last one's. */
  forget(): void {
    this.#chain = undefined;
    this.#shown = waitsOf();
  }

  #clicked(input: Pointed, desk: Desk): void {
    const level = this.#levelAt(input, desk);
    const at = this.#pointed(input, level, desk);
    const chain = this.#chain;

    if (at === undefined) return;

    if (chain === undefined) this.#chain = { level, from: at.place };
    else if (same(at.place, chain.from)) this.#chain = undefined;
    else this.#drawn(chain, at.place, desk);
  }

  /** A line from the chain's last point to `place`, one step; refused, the chain stays. */
  #drawn(chain: Chain, place: Flat, desk: Desk): void {
    if (desk.steps.answer({ op: "drawLine", points: [chain.from, place] }) !== undefined)
      this.#chain = { ...chain, from: place };
  }
}

export const line = (): ChosenMode => new Line();
