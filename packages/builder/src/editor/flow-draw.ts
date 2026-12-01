// The flow lines the engine derives (#984, #985, ADR 34 *The grid object and flow lines*), wide
// enough to read. In the editor each is solid in the 2D flow's colour of what it runs from (ADR
// 21): a string's and an inverter's the sun's, a battery's, a wallbox's the car's, a meter's the
// grid's import. On the dashboard the host hands each line's live state: a resting line is a faint
// cable as the 2D flow's idle rail; a flowing one is its lit rail with charges, solid dashes one
// pixel wider, travelling the line in its crossing time, or lit and still where nothing moves; a
// removed device's is not drawn.
// Nothing picks them: the engine's pick never strikes a line.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { FlowLine, FlowSource, Id } from "@sunreye/scene";
import { type Color, Group } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { cssColour } from "../scene/backdrop.ts";

/** Each source's colour in the 2D flow, and what stands for it on a page without its tokens. */
const SOURCE_COLOURS: Readonly<Record<FlowSource, string>> = {
  string: "var(--e-solar, oklch(0.665 0.148 67))",
  inverter: "var(--e-solar, oklch(0.665 0.148 67))",
  battery: "var(--e-battery, oklch(0.645 0.14 157))",
  wallbox: "var(--e-ev, oklch(0.56 0.2 300))",
  meter: "var(--e-import, oklch(0.56 0.217 22))",
};

/** The 2D flow's idle rail: the page's foreground, faint. */
const CABLE = "var(--foreground, oklch(0.2 0 0))";

/** What the host hands of one line each live tick: its colour, which way its power runs, if it
 * runs, or whether its device is gone, and its 2D flow pulse's share and crossing seconds. */
export interface Flowing {
  readonly colour: string;
  readonly way: "forward" | "back" | "rest" | "hidden";
  readonly share: number;
  readonly dur: number;
}

/** Every flow line's live state by what it runs from, and whether nothing travels: a stalled
 * plant stops the charges with the numbers (ADR 21). */
export interface LiveLines {
  readonly states: ReadonlyMap<Id, Flowing>;
  readonly still: boolean;
}

/** What judges a loop that draws on its own (the motion tier, ADR 21): held while dashes travel,
 * told each frame they move. */
export interface Pacer {
  readonly loop: () => () => void;
  readonly frame: (now: number) => void;
}

const UNPACED: Pacer = { loop: () => () => {}, frame: () => {} };

/** Pixels wide in the editor, and a resting cable's. */
const WIDE = 3;
const CABLE_WIDE = 2;

/** Metres of a dash and of the gap after it. */
const DASH = 0.35;
const GAP = 0.5;

/** The longest a frame may move a dash, in seconds: a page that slept resumes, not leaps. */
const LONGEST_STEP = 0.25;

interface Drawn {
  /** The rail, and the charges over it, along the same points. */
  readonly line: Line2;
  readonly charge: Line2;
  readonly kind: FlowSource;
  /** Metres from its start to its end. */
  length: number;
  state: Flowing | undefined;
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

      if (drawn.state !== undefined && same(drawn.state, state) && !changed) continue;

      drawn.state = state;
      this.#look(drawn);
      changed = true;
    }

    this.#moved();

    return changed;
  }

  /** Moves the travelling dashes to `now`, in ms. True while any travels, so the host draws on. */
  advance(now: number): boolean {
    const step = this.#last === undefined ? 0 : Math.min(LONGEST_STEP, (now - this.#last) / 1000);
    let travels = false;

    for (const drawn of this.#lines.values()) {
      const way = travel(drawn, this.#still);

      if (way === 0) continue;

      const speed = drawn.length / (drawn.state?.dur ?? 1);

      drawn.charge.material.dashOffset -= way * speed * step;
      travels = true;
    }

    this.#last = travels ? now : undefined;

    if (travels) this.#pacer.frame(now);

    return travels;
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
      kind: line.kind,
      length: 0,
      state: this.#live ? RESTING : undefined,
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
    // One geometry: the charges' distances are the rail's.
    drawn.charge.computeLineDistances();
    drawn.length = points
      .slice(1)
      .reduce(
        (sum, [x, y, z], at) =>
          sum + Math.hypot(...[x, y, z].map((v, axis) => v - (points[at]?.[axis] ?? v))),
        0,
      );
  }

  /** Dresses `drawn` as its state asks: none is the editor's look. */
  #look(drawn: Drawn): void {
    const { line, charge, kind, state } = drawn;

    line.visible = state?.way !== "hidden";
    charge.visible = line.visible && isLit(state) && !this.#still;
    line.material.color.copy(this.#colour(colourOf(kind, state)));
    charge.material.color.copy(line.material.color);
    weigh(drawn);
  }

  #colour(css: string): Color {
    const kept = this.#colours.get(css) ?? this.#colourOf(css);

    this.#colours.set(css, kept);

    return kept;
  }

  /** Holds the motion tier's loop while anything travels, and lets it go after. */
  #moved(): void {
    const travels = [...this.#lines.values()].some((drawn) => travel(drawn, this.#still) !== 0);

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

const RESTING: Flowing = { colour: CABLE, way: "rest", share: 0, dur: 1 };

function same(one: Flowing, other: Flowing): boolean {
  return (
    one.colour === other.colour &&
    one.way === other.way &&
    one.share === other.share &&
    one.dur === other.dur
  );
}

/** Which way `drawn`'s dashes travel: 1 forward, −1 back, 0 not at all. */
function travel(drawn: Drawn, still: boolean): number {
  if (still || !drawn.line.visible) return 0;

  if (drawn.state?.way === "forward") return 1;

  return drawn.state?.way === "back" ? -1 : 0;
}

const isLit = (state: Flowing | undefined): boolean =>
  state?.way === "forward" || state?.way === "back";

const colourOf = (kind: Drawn["kind"], state: Flowing | undefined): string => {
  if (state === undefined) return SOURCE_COLOURS[kind];

  return isLit(state) ? state.colour : CABLE;
};

/** The rail's width and opacity, and its charges': the 2D flow's lite rail is wider and brighter
 * as the plant works harder. */
function weigh({ line, charge, state }: Drawn): void {
  const material = line.material;

  if (state === undefined) {
    material.linewidth = WIDE;
    material.opacity = 1;
  } else if (isLit(state)) {
    material.linewidth = 2 + state.share * 3;
    material.opacity = 0.4 + state.share * 0.48;
    charge.material.linewidth = material.linewidth + 1;
  } else {
    material.linewidth = CABLE_WIDE;
    material.opacity = 0.15;
  }
}
