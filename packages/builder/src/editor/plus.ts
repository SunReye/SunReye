// What a "＋" adds (ADR 35 *The inspector*, #1025): the level's own objects from its list's header,
// what stands on a building or a roof face from its page, each by the menu's words.
import { m } from "../paraglide/messages.js";
import { ADD_ACTIONS } from "./adding.ts";
import type { Entry, View } from "./editor.ts";
import type { Choice } from "./menu.ts";
import { OBSTACLE_ACTIONS, SURROUNDING_ACTIONS } from "./ground-adding.ts";
import { labelOf } from "./menu-words.ts";
import { DORMER_ACTIONS, ROOF_ACTIONS } from "./ready.ts";
import { ADD_CHIMNEY, ADD_WINDOW } from "./roof-adding.ts";
import type { Counted } from "./row-groups.ts";

/** One add: an action, or an entry where it adds with a value (a string without modules). */
export type Add =
  | { readonly action: Choice; readonly label: string }
  | { readonly entry: Entry; readonly label: string };

/** A run of adds, under a title where there are several. */
export interface Plus {
  readonly title?: string;
  readonly items: readonly Add[];
}

const run = (actions: readonly Choice[], title?: string): Plus => ({
  ...(title !== undefined && { title }),
  items: actions.map((action) => ({ action, label: labelOf({ action }, false) })),
});

/** What the page `view` shows adds: a list's level's objects, a selected face's dormers and roof
 * items, a selected building's, part's or opening's walls' windows, doors and balconies. */
export function plusOf({
  inspected,
  level,
  openings,
  dormers,
  roofItems,
  obstacles,
  wiring,
}: Pick<
  View,
  "inspected" | "level" | "openings" | "dormers" | "roofItems" | "obstacles" | "wiring"
>): readonly Plus[] {
  const [one, ...more] = inspected;

  if (one === undefined) return listPlus(level, obstacles, wiring?.strings.length);

  if (more.length > 0) return [];

  if (one.kind === "face")
    return [
      ...(dormers ? [run(DORMER_ACTIONS, m.editor_add_dormer())] : []),
      ...(roofItems ? [run([ADD_CHIMNEY, ADD_WINDOW], m.editor_add_roof_item())] : []),
    ];

  const walled = one.kind === "building" || one.kind === "part";

  return walled && openings ? [run(ADD_ACTIONS)] : [];
}

/** What the header of the list of `level` adds. */
function listPlus(
  level: View["level"],
  obstacles: boolean,
  strings: number | undefined,
): readonly Plus[] {
  // A string is made by wiring; one typed without modules is added here (ADR 35).
  if (level === "strings" && strings !== undefined)
    return [
      {
        items: [
          {
            entry: { addString: m.editor_string_named({ number: strings + 1 }) },
            label: m.editor_strings_add(),
          },
        ],
      },
    ];

  if (level === "buildings")
    return [run(["rectangle", "line", "roofFromLines"]), run(ROOF_ACTIONS, m.editor_add_roof())];

  return level === "surroundings" && obstacles
    ? [
        run(OBSTACLE_ACTIONS, m.editor_add_obstacle()),
        run(SURROUNDING_ACTIONS, m.editor_add_surroundings()),
      ]
    : [];
}

/** What the "＋" of a kind's list adds: windows and doors to a list of openings, a balcony to one
 * of balconies; none for the kinds that stand on a roof. */
export function kindPlus(name: Counted, openings: boolean): readonly Plus[] {
  if (!openings) return [];

  if (name === "balcony") return [run(["add.balcony"])];

  return name === "opening" ? [run(ADD_ACTIONS.filter((action) => action !== "add.balcony"))] : [];
}
