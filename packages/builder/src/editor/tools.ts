// The modes built so far (ADR 31, #908): each later mode registers its tool here, and its verb
// shows in the menu once it does.
import { OUTLINING, type Filter, type Mode } from "./filter.ts";
import { line } from "./line.ts";
import { outlining } from "./outlining.ts";
import { rectangle } from "./rectangle.ts";
import { roofing } from "./roofing.ts";
import { select } from "./select.ts";
import {
  Button,
  type Desk,
  type Modifiers,
  type PointerInput,
  type Pointed,
  type Tool,
} from "./tool.ts";
import { transform } from "./transform.ts";

export { Button, select };

export type { Desk, Modifiers, Mode, PointerInput, Pointed, Tool };

export const TOOLS: Partial<Record<Mode, () => Tool>> = {
  select,
  move: transform,
  rotate: transform,
  resize: transform,
  [OUTLINING]: outlining,
  line,
  rectangle,
  roofFromLines: roofing,
};

/** Whether `action` names a mode that is built. */
export const isMode = (action: string): action is Mode => Object.hasOwn(TOOLS, action);

/** The modes of `filter` that are built. */
export const builtOf = ({ modes }: Readonly<Filter>): readonly Mode[] =>
  modes.filter((mode) => TOOLS[mode] !== undefined);

/** The modes that take one object: with several selected they ask for one. */
export const SINGLE: readonly Mode[] = ["resize", "editShape"];

/** The modes that act on the selection: chosen with none, they ask for one. */
export const GRIPPED: readonly Mode[] = ["move", "rotate", "resize", "editShape"];

/** The modes a double click leaves for Edit shape: those whose click selects. */
export const ENTERING: readonly Mode[] = ["select", "move", "rotate", "resize"];
