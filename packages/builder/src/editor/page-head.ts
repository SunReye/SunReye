// The line under a page's title (ADR 35 *The inspector*, #1025): how many a list holds, the facts
// of what a page is about.
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";
import { factsOf } from "./menu-shape.ts";
import { rowsOfKind, walledOf, type Counted } from "./row-groups.ts";
import { COUNTED_WORDS, rowWords, titlesOf, type Titles } from "./row-words.ts";
import type { Id } from "@sunreye/scene";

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

/** A kind of what stands on a building, opened as a list of its own. */
export interface Kinded {
  readonly building: Id;
  readonly name: Counted;
}

/** What `kinded` says of itself under its title: how many, and on how many walls for openings. */
function kindedSub({ listed }: Pick<View, "listed">, { building, name }: Kinded): string {
  const rows = rowsOfKind(listed, building, name);

  return name === "opening"
    ? m.editor_openings_on_walls({ count: rows.length, walls: walledOf(rows).length })
    : String(rows.length);
}

/** The head of the page `view` shows: its title, the title of the page above and the line under
 * it; a kind of what stands on a building, where `kinded` has one open, is a page of its own. */
export function headOf(
  view: View,
  kinded?: Kinded,
): Titles & { readonly sub?: string | undefined } {
  if (kinded === undefined) return { ...titlesOf(view), sub: subOf(view) };

  const row = view.listed.find(({ id, depth }) => depth === 0 && id === kinded.building);

  return {
    title: COUNTED_WORDS[kinded.name](),
    ...(row !== undefined && { back: rowWords(row) }),
    sub: kindedSub(view, kinded),
  };
}
