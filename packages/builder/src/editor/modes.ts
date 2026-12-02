// The modes built so far (ADR 31, #908): each later mode registers itself here, and its verb
// shows in the menu once it does.
import { EDIT_POINTS, type Filter, type Mode } from "./filter.ts";
import { line } from "./line.ts";
import { editPoints } from "./edit-shape.ts";
import { fenceChain } from "./fence-chain.ts";
import { MODULE_MODES } from "./module-modes.ts";
import { rectangle } from "./rectangle.ts";
import { roofFromLines } from "./roof-from-lines.ts";
import { select } from "./select.ts";
import type { ChosenMode } from "./mode.ts";
import { transform } from "./transform.ts";

export type { Mode };

export const MODES: Partial<Record<Mode, () => ChosenMode>> & { select: () => ChosenMode } = {
  select,
  move: transform,
  rotate: transform,
  resize: transform,
  [EDIT_POINTS]: editPoints,
  line,
  rectangle,
  roofFromLines,
  fence: fenceChain,
  ...MODULE_MODES,
};

export const isMode = (action: string): action is Mode => Object.hasOwn(MODES, action);

export const builtOf = ({ modes }: Readonly<Filter>): readonly Mode[] =>
  modes.filter((mode) => MODES[mode] !== undefined);

/** The modes that take one object: with several selected they ask for one. */
export const SINGLE: readonly Mode[] = ["resize", "editShape"];

/** The modes that act on the selection: chosen with none, they ask for one. */
export const GRIPPED: readonly Mode[] = ["move", "rotate", "resize", "editShape"];

/** The modes a double click leaves for Edit shape: those whose click selects. */
export const ENTERING: readonly Mode[] = ["select", "move", "rotate", "resize"];
