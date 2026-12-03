// An empty list (ADR 35 *An empty list*, #1028): what goes there and its one way to add. The
// templates stay the Buildings list's own empty state.
import { m } from "../paraglide/messages.js";
import type { Choice } from "./menu.ts";
import type { View } from "./editor.ts";
import type { Level } from "./levels.ts";
import type { Mode } from "./filter.ts";

/** What an empty list says, and what it offers. */
export interface Empty {
  readonly text: string;
  /** The one way to add, where the filter offers it. */
  readonly add?: { readonly action: Choice | Mode; readonly label: string };
}

type Held = Pick<View, "level" | "listed" | "wiring" | "templates" | "modes" | "obstacles">;

/** The list of `level` empty: what goes there and the add its filter offers. */
function emptied(
  level: Level,
  { modes, obstacles }: Pick<Held, "modes" | "obstacles">,
): Empty | undefined {
  if (level === "buildings")
    return {
      text: m.editor_empty_buildings(),
      add: { action: "rectangle", label: m.editor_empty_draw() },
    };

  if (level === "surroundings")
    return {
      text: m.editor_empty_surroundings(),
      ...(obstacles && { add: { action: "add.groundSurface", label: m.editor_empty_ground() } }),
    };

  if (level === "modules")
    return {
      text: m.editor_empty_modules(),
      ...(modes.includes("layRow") && {
        add: { action: "layRow", label: m.editor_mode_lay_row() },
      }),
    };

  return level === "strings"
    ? {
        text: m.editor_empty_strings(),
        ...(modes.includes("wire") && { add: { action: "wire", label: m.editor_mode_wire() } }),
      }
    : undefined;
}

/** What the level in force says where it holds nothing; none where it holds something, where its
 * templates are the empty state, or where it has no list (Equipment lists the grid, Ertrag the
 * results). */
export function emptyOf(view: Readonly<View>): Empty | undefined {
  const { level, listed, wiring, templates } = view;

  if (level === undefined || (level === "buildings" && templates)) return undefined;

  const holds =
    level === "strings"
      ? (wiring?.strings.length ?? 0) + (wiring?.unwired.length ?? 0) > 0
      : listed.length > 0;

  return holds ? undefined : emptied(level, view);
}
