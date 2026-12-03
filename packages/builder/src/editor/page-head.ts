// The line under a page's title (ADR 35 *The inspector*, #1025): how many a list holds, the facts
// of what a page is about.
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";
import { factsOf } from "./menu-shape.ts";

/** How many a level's list holds, in its words: none for a level that counts nothing. */
function countOf({ level, listed }: Pick<View, "level" | "listed">): string | undefined {
  if (level === "buildings")
    return m.editor_count_buildings({ count: listed.filter(({ depth }) => depth === 0).length });

  if (level === "modules")
    return m.editor_count_roofs({ count: listed.filter(({ kind }) => kind === "face").length });

  if (level === "surroundings") return m.editor_selected_count({ count: listed.length });

  return level === "equipment" ? m.editor_count_devices({ count: listed.length }) : undefined;
}

/** What stands under the title of the page `view` shows: the facts of the one object selected,
 * else the count of its level's list. */
export function subOf(view: Pick<View, "inspected" | "level" | "listed">): string | undefined {
  const [one, ...more] = view.inspected;

  if (one === undefined) return countOf(view);

  return more.length === 0 ? factsOf(one.values) : undefined;
}
