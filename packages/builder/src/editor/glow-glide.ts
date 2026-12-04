// The modules' live glow eases to each tick (ADR 35 *Motion*): 400 ms ease-in-out; a move under
// a hundredth of the range steps in one frame, and an unchanged tick draws nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- ReadonlyMap carries callback signatures. */
import type { Id } from "@sunreye/scene";
import { easeInOut } from "@sunreye/ui/motion/ease";

/** How long a module's glow eases to a live tick, in ms (ADR 35 *Motion*). */
export const GLOW_MS = 400;

/** A move under this share of the range steps in one frame instead of starting a glide. */
const VISIBLE = 0.01;

export type GlideStep = "none" | "step" | "glide";

/** Maximum difference between two module-light maps across all keys in either. */
function maxShift(a: ReadonlyMap<Id, number>, b: ReadonlyMap<Id, number>): number {
  let max = 0;

  for (const [id, value] of b) {
    const delta = Math.abs(value - (a.get(id) ?? 0));

    if (delta > max) max = delta;
  }

  for (const [id, value] of a) {
    if (b.has(id)) continue;

    const delta = Math.abs(value);

    if (delta > max) max = delta;
  }

  return max;
}

export class GlowGlide {
  #from: ReadonlyMap<Id, number> = new Map();
  #to: ReadonlyMap<Id, number> = new Map();
  #start = 0;
  #duration = 0;
  #set = false;
  #active = false;

  get active(): boolean {
    return this.#active;
  }

  /** Eases toward `target` from `now`, in ms; `instant` steps in one frame. */
  to(target: ReadonlyMap<Id, number>, now: number, instant: boolean): GlideStep {
    const current = this.#set ? this.at(now) : new Map<Id, number>();
    const shift = maxShift(current, target);

    if (this.#set && shift === 0) return "none";

    const next = new Map(target);
    const step = !this.#set || instant || shift < VISIBLE;

    this.#set = true;
    this.#from = step ? next : current;
    this.#to = next;
    this.#start = now;
    this.#duration = step ? 0 : GLOW_MS;
    this.#active = !step;

    return step ? "step" : "glide";
  }

  /** Module light values at `now`, in ms; clears `active` once the target is reached. */
  at(now: number): ReadonlyMap<Id, number> {
    if (!this.#active || this.#duration <= 0 || now - this.#start >= this.#duration) {
      this.#active = false;

      return this.#to;
    }

    const t = easeInOut((now - this.#start) / this.#duration);
    const out = new Map<Id, number>();

    for (const [id, to] of this.#to) {
      const from = this.#from.get(id) ?? 0;

      out.set(id, from + (to - from) * t);
    }

    for (const [id, from] of this.#from) {
      if (this.#to.has(id)) continue;

      out.set(id, from * (1 - t));
    }

    return out;
  }
}
