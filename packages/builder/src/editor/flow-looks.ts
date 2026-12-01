// How a flow line looks (#984, #985, ADR 34, ADR 21). In the editor each is solid, told apart by
// DC and AC as the 2D flow tells them: DC in sunlight's colour, as the inverter takes it in, AC in
// the house's, as it gives it out. On the dashboard the host hands each line's live state: a
// resting line is faint, as the 2D flow's idle lines are; a flowing one is lit in its power's
// colour at the 2D flow's width and brightness for it; a removed device's is not drawn.
import type { FlowLine, Id } from "@sunreye/scene";

/** A line's colour in the editor by its current: the 2D flow's sunlight and house. */
const CURRENT_COLOURS: Readonly<Record<FlowLine["current"], string>> = {
  dc: "var(--e-solar)",
  ac: "var(--e-house)",
};

/** The 2D flow's idle lines: the page's foreground, faint. */
const IDLE = "var(--foreground)";

/** What the host hands of one line each live tick: its colour, which way its power runs, if it
 * runs, or whether its device is gone, and the 2D flow's width, brightness and crossing seconds
 * for its power. */
export interface Flowing {
  readonly colour: string;
  readonly way: "forward" | "back" | "rest" | "hidden";
  /** Pixels wide. */
  readonly width: number;
  readonly opacity: number;
  readonly dur: number;
}

/** Every flow line's live state by what it runs from, and whether nothing travels: a stalled
 * plant stops the charges with the numbers (ADR 21). */
export interface LiveLines {
  readonly states: ReadonlyMap<Id, Flowing>;
  readonly still: boolean;
}

/** Pixels wide in the editor. */
export const WIDE = 3;

/** A line's width in pixels and its opacity. */
export type Weight = readonly [width: number, opacity: number];

export const RESTING: Flowing = { colour: IDLE, way: "rest", width: 2, opacity: 0.15, dur: 1 };

export const sameState = (one: Flowing, other: Flowing): boolean =>
  one.colour === other.colour &&
  one.way === other.way &&
  one.width === other.width &&
  one.opacity === other.opacity &&
  one.dur === other.dur;

export const same = (one: Weight, other: Weight): boolean =>
  one[0] === other[0] && one[1] === other[1];

export const isLit = (state: Flowing | undefined): boolean =>
  state?.way === "forward" || state?.way === "back";

/** A line's colour: its current's in the editor, where `state` is none; its power's lit, else
 * the idle lines'. */
export const lineColour = (current: FlowLine["current"], state: Flowing | undefined): string => {
  if (state === undefined) return CURRENT_COLOURS[current];

  return isLit(state) ? state.colour : IDLE;
};

/** The weight `state` asks for: the editor's, a resting line's, or what the host handed. */
export function weightOf(state: Flowing | undefined): Weight {
  if (state === undefined) return [WIDE, 1];

  return isLit(state) ? [state.width, state.opacity] : [RESTING.width, RESTING.opacity];
}
