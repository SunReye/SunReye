// The modes built so far (ADR 31, #908): each later mode registers its tool here, and its verb
// shows in the menu once it does.
import type { Filter, Mode } from "./filter.ts";
import { rectangle } from "./rectangle.ts";
import { select } from "./select.ts";
import type { Tool } from "./tool.ts";
import { transform } from "./transform.ts";

export { select };

export const TOOLS: Partial<Record<Mode, () => Tool>> = {
  select,
  move: transform,
  rotate: transform,
  rectangle,
};

/** The modes of `filter` that are built. */
export const builtOf = ({ modes }: Readonly<Filter>): readonly Mode[] =>
  modes.filter((mode) => TOOLS[mode] !== undefined);

/** The modes that act on the selection: chosen with none, they ask for one. */
export const GRIPPED: readonly Mode[] = ["move", "rotate"];
