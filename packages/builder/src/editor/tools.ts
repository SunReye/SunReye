// The modes built so far (ADR 31): each later mode registers its tool here.
import type { Filter, Mode } from "./filter.ts";
import { rectangle } from "./rectangle.ts";
import { select } from "./select.ts";
import type { Tool } from "./tool.ts";

export const TOOLS: { readonly select: () => Tool } & Partial<Record<Mode, () => Tool>> = {
  select,
  rectangle,
};

/** The modes of `filter` that are built. */
export const builtOf = ({ modes }: Readonly<Filter>): readonly Mode[] =>
  modes.filter((mode) => TOOLS[mode] !== undefined);
