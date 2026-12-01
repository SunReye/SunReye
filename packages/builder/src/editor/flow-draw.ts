// The flow lines the engine derives (#984, #985, ADR 34 *The grid object and flow lines*), drawn
// as `flow-looks.ts` dresses them: on the dashboard a flowing one's width and brightness ease to
// each tick, and its charges, solid dashes a pixel wider, travel it in its crossing time, unless
// nothing moves.
// Nothing picks them: the engine's pick never strikes a line.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { FlowLine, Id } from "@sunreye/scene";
import { type Color, Group } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { cssColour } from "../scene/backdrop.ts";
import { isLit, lineColour, RESTING, same, sameState, WIDE, weightOf } from "./flow-looks.ts";
import type { Flowing, Weight } from "./flow-looks.ts";

export type { Flowing, LiveLines } from "./flow-looks.ts";

/** What judges a loop that draws on its own (the motion tier, ADR 21): held while dashes travel
 * or a line eases, told each frame they move. */
export interface Pacer {
  readonly loop: () => () => void;
  readonly frame: (now: number) => void;
}

const UNPACED: Pacer = { loop: () => () => {}, frame: () => {} };

/** Metres of a dash and of the gap after it. */
const DASH = 0.35;
const GAP = 0.5;

/** The longest a frame may move a dash, in seconds: a page that slept resumes, not leaps. */
const LONGEST_STEP = 0.25;

/** How long a line's width and brightness ease to a tick, in ms: a little longer than the
 * stream's second between ticks, so they glide (ADR 21 *Live ticks*). */
export const EASE_MS = 1200;

interface Drawn {
  /** The line, and the charges over it, along the same points. */
  readonly line: Line2;
  readonly charge: Line2;
  readonly current: FlowLine["current"];
  /** Metres from its start to its end. */
  length: number;
  state: Flowing | undefined;
  /** Its weight as drawn, and where it eases from and since when, while it eases. */
  shown: Weight;
  ease?: { readonly from: Weight; since: number | undefined } | undefined;
}

export class FlowDraw {
  readonly group = new Group();
  /** Each line drawn, by what it runs from. */
  readonly #lines = new Map<Id, Drawn>();
  readonly #colourOf: (css: string) => Color;
  readonly #colours = new Map<string, Color>();
  readonly #pacer: Pacer;
  #still = false;
  /** Live states are handed: a line drawn new rests until one names it. */
  #live = false;
  /** When `advance` last moved the dashes, in ms; none while nothing travels. */
  #last: number | undefined;
  /** Held while dashes travel: the motion tier judges the loop's frames (ADR 21). */
  #loop: (() => void) | undefined;

  constructor(colourOf: (css: string) => Color = cssColour, pacer: Pacer = UNPACED) {
    this.#colourOf = colourOf;
    this.#pacer = pacer;
    this.group.name = "flow lines";
  }

  /** Draws the lines an answer carries, each in place of the one from what it runs from; one
   * without points went. True when anything changed. */
  show(lines: readonly FlowLine[]): boolean {
    for (const line of lines) {
      const held = this.#lines.get(line.from);

      if (line.points.length < 2) this.#drop(line.from);
      else if (held === undefined) this.#add(line);
      else this.#trace(held, line);
    }

    this.#moved();

    return lines.length > 0;
  }

  /** Each line's live state, by what it runs from; a line not named rests. `still`: nothing
   * travels. True when anything drawn changed: a tick that changes no line draws nothing. */
  live(states: ReadonlyMap<Id, Flowing>, still: boolean): boolean {
    let changed = still !== this.#still || !this.#live;

    this.#still = still;
    this.#live = true;

    for (const [from, drawn] of this.#lines) {
      const state = states.get(from) ?? RESTING;

      if (drawn.state !== undefined && sameState(drawn.state, state) && !changed) continue;

      drawn.state = state;
      this.#look(drawn);
      changed = true;
    }

    this.#moved();

    return changed;
  }

  /** Moves the travelling dashes and the easing lines to `now`, in ms. True while any travels
   * or eases, so the host draws on. */
  advance(now: number): boolean {
    const step = this.#last === undefined ? 0 : Math.min(LONGEST_STEP, (now - this.#last) / 1000);
    let moves = false;

    for (const drawn of this.#lines.values()) {
      const way = travel(drawn, this.#still);

      if (way !== 0) {
        const speed = drawn.length / (drawn.state?.dur ?? 1);

        drawn.charge.material.dashOffset -= way * speed * step;
        moves = true;
      }

      if (drawn.ease !== undefined) {
        eased(drawn, now);
        moves = true;
      }
    }

    this.#last = moves ? now : undefined;

    if (moves) this.#pacer.frame(now);

    this.#moved();

    return moves;
  }

  dispose(): void {
    for (const from of this.#lines.keys()) this.#drop(from);

    this.#loop?.();
    this.#loop = undefined;
  }

  #add(line: FlowLine): void {
    const geometry = new LineGeometry();

    const drawn: Drawn = {
      line: new Line2(geometry, new LineMaterial({ transparent: true })),
      charge: new Line2(geometry, new LineMaterial({ dashed: true, dashSize: DASH, gapSize: GAP })),
      current: line.current,
      length: 0,
      state: this.#live ? RESTING : undefined,
      shown: [WIDE, 1],
    };

    drawn.line.name = `flow ${String(line.from)}`;
    drawn.charge.name = `flow ${String(line.from)} charges`;
    drawn.line.renderOrder = 1;
    drawn.charge.renderOrder = 2;
    this.#trace(drawn, line);
    this.#look(drawn);
    this.#lines.set(line.from, drawn);
    this.group.add(drawn.line, drawn.charge);
  }

  #trace(drawn: Drawn, { points }: FlowLine): void {
    drawn.line.geometry.setPositions(points.flat());
    // One geometry: the charges' distances are the line's.
    drawn.charge.computeLineDistances();
    drawn.length = points
      .slice(1)
      .reduce(
        (sum, [x, y, z], at) =>
          sum + Math.hypot(...[x, y, z].map((v, axis) => v - (points[at]?.[axis] ?? v))),
        0,
      );
  }

  /** Dresses `drawn` as its state asks: none is the editor's look. A lit line eases to its weight
   * from the one it shows, unless nothing moves. */
  #look(drawn: Drawn): void {
    const { line, charge, current, state } = drawn;
    const target = weightOf(state);

    line.visible = state?.way !== "hidden";
    charge.visible = line.visible && isLit(state) && !this.#still;
    line.material.color.copy(this.#colour(lineColour(current, state)));
    charge.material.color.copy(line.material.color);

    if (isLit(state) && !this.#still && !same(drawn.shown, target))
      drawn.ease = { from: drawn.shown, since: undefined };
    else {
      drawn.ease = undefined;
      weigh(drawn, target);
    }
  }

  #colour(css: string): Color {
    const kept = this.#colours.get(css) ?? this.#colourOf(css);

    this.#colours.set(css, kept);

    return kept;
  }

  /** Holds the motion tier's loop while anything travels or eases, and lets it go after. */
  #moved(): void {
    const travels = [...this.#lines.values()].some(
      (drawn) => travel(drawn, this.#still) !== 0 || drawn.ease !== undefined,
    );

    if (travels) this.#loop ??= this.#pacer.loop();
    else {
      this.#loop?.();
      this.#loop = undefined;
      this.#last = undefined;
    }
  }

  #drop(from: Id): void {
    const drawn = this.#lines.get(from);

    if (drawn === undefined) return;

    this.group.remove(drawn.line, drawn.charge);
    drawn.line.geometry.dispose();
    drawn.line.material.dispose();
    drawn.charge.material.dispose();
    this.#lines.delete(from);
  }
}

/** Which way `drawn`'s dashes travel: 1 forward, −1 back, 0 not at all. */
function travel(drawn: Drawn, still: boolean): number {
  if (still || !drawn.line.visible) return 0;

  if (drawn.state?.way === "forward") return 1;

  return drawn.state?.way === "back" ? -1 : 0;
}

/** Draws `drawn` at `weight`, its charges a pixel wider. */
function weigh(drawn: Drawn, weight: Weight): void {
  const [width, opacity] = weight;

  drawn.shown = weight;
  drawn.line.material.linewidth = width;
  drawn.line.material.opacity = opacity;
  drawn.charge.material.linewidth = width + 1;
}

/** `drawn` eased to `now`, out of its ease once there. */
function eased(drawn: Drawn, now: number): void {
  if (drawn.ease === undefined) return;

  drawn.ease.since ??= now;

  const done = (now - drawn.ease.since) / EASE_MS;
  const [from, to] = [drawn.ease.from, weightOf(drawn.state)];

  if (done >= 1) {
    drawn.ease = undefined;
    weigh(drawn, to);

    return;
  }

  // Out: quick at first, settling into the tick's value.
  const out = 1 - (1 - done) ** 2;

  weigh(drawn, [from[0] + (to[0] - from[0]) * out, from[1] + (to[1] - from[1]) * out]);
}
