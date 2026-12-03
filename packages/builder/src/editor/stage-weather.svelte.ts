// What moves with the weather on the editor's stage (ADR 23 "Motion"): what falls and the lens
// glass, in the weather loop, the one loop the editor draws in. It runs while either moves, on the
// full tier, with the tab shown and the canvas on screen, each frame held to the frame limit and
// counted for the frame watch (ADR 21); stopped, it asks one frame more to settle the picture.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws with the studio. */
import { motion } from "../motion/tier.svelte.ts";
import { Loop, pauseUnseen } from "../scene/loop.ts";
import type { Studio } from "../scene/studio.ts";
import { weatherMoves, type Moving } from "../scene/weather-moves.svelte.ts";

/** The weather loop on `studio`: it draws in frames `due` allows, counted for the frame watch,
 * and once stopped asks a frame of the stage's own through `changed`. */
function loopOn(studio: Studio, due: (now: number) => boolean, changed: () => void): Loop {
  let looping: (() => void) | undefined;

  return new Loop({
    frames: {
      request: (frame) => requestAnimationFrame(frame),
      cancel: (id) => {
        cancelAnimationFrame(id);
      },
    },
    due,
    draw: () => {
      studio.render();
    },
    count: (now) => {
      motion.frame(now);
    },
    // The frame watch judges the loop by its own frames while it runs (ADR 21).
    started: () => {
      looping = motion.loop();
    },
    stopped: () => {
      looping?.();
      changed();
    },
  });
}

export class StageWeather {
  readonly #loop: Loop;
  #falling = $state.raw<Moving["falling"]>(null);
  #glass = $state.raw<Moving["glass"]>(null);
  readonly #stop: () => void;

  /** The weather's moves on `studio`, drawn in frames `due` allows; `changed` asks a frame of the
   * stage's own. */
  constructor(studio: Studio, due: (now: number) => boolean, changed: () => void) {
    this.#loop = loopOn(studio, due, changed);
    const unwatch = pauseUnseen(this.#loop, studio.renderer.domElement);
    const [falling, glass] = [() => this.#falling, () => this.#glass];

    // Read in the effects below: each follows what it reads.
    const moving: Moving = {
      get falling() {
        return falling();
      },
      get glass() {
        return glass();
      },
    };

    let unmove: (() => void) | undefined;

    const unroot = $effect.root(() => {
      unmove = weatherMoves(studio, this.#loop, changed, moving);
    });

    this.#stop = () => {
      unmove?.();
      unroot();
      unwatch();
    };
  }

  /** The loop draws the studio's frames: a change waits for its next one. */
  get looping(): boolean {
    return this.#loop.running;
  }

  /** What falls and what is on the lens now. */
  set({ falling, glass }: Moving): void {
    this.#falling = falling;
    this.#glass = glass;
  }

  dispose(): void {
    this.#stop();
  }
}
