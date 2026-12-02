// The context menu's row icons (ADR 31 *The menu*, #1016): one per verb; an add takes a plus.
import Compass from "@lucide/svelte/icons/compass";
import Copy from "@lucide/svelte/icons/copy";
import Move from "@lucide/svelte/icons/move";
import Plus from "@lucide/svelte/icons/plus";
import RotateCw from "@lucide/svelte/icons/rotate-cw";
import Scaling from "@lucide/svelte/icons/scaling";
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import Spline from "@lucide/svelte/icons/spline";
import Trash2 from "@lucide/svelte/icons/trash-2";
import { EDIT_POINTS } from "./filter.ts";

type Icon = typeof Move;

const VERB_ICONS = new Map<string, Icon>([
  ["move", Move],
  ["rotate", RotateCw],
  ["resize", Scaling],
  [EDIT_POINTS, Spline],
  ["duplicate", Copy],
  ["delete", Trash2],
  ["properties", SlidersHorizontal],
  ["alignView", Compass],
]);

/** The icon of `action`'s row; none where the row has none, and its column stays empty. */
export function iconOf(action: string): Icon | undefined {
  return VERB_ICONS.get(action) ?? (action.startsWith("add.") ? Plus : undefined);
}
