// The inspector's drill-in levels (ADR 35 *Layout*), each by the action that opens it, and the
// level that owns what a menu row does (ADR 31 *The menu*, #1017).
import { DRAWING_ACTIONS, isGrounding } from "./ground-adding.ts";
import { isReady } from "./ready.ts";
import { isWireAuto } from "./wire-actions.ts";

export const LEVELS = {
  "level.buildings": "buildings",
  "level.surroundings": "surroundings",
  "level.equipment": "equipment",
  "level.modules": "modules",
  "level.strings": "strings",
  "level.ertrag": "ertrag",
} as const;

export type Drilled = keyof typeof LEVELS;

export type Level = (typeof LEVELS)[Drilled];

/** The filter each level puts in force, by the host's name for it. */
export type Levels = Readonly<Record<Level, string>>;

const DRAWING: ReadonlySet<string> = new Set(DRAWING_ACTIONS);

/** The level that owns `action`, which a row chosen from the menu goes to first; none for one
 * every level takes as it is. Equipment objects go to their level themselves, once added. */
export function ownerOfAction(action: string): Level | undefined {
  if (DRAWING.has(action) || (isReady(action) && action.startsWith("roof."))) return "buildings";

  if (isWireAuto(action)) return "strings";

  return isGrounding(action) ? "surroundings" : undefined;
}

/** Whether `level`, chosen by hand, is the one in force: level `kept`, with its filter in force.
 * Chosen again it changes nothing, whichever control chose it. */
export const isKept = (
  level: Level,
  kept: Level | undefined,
  {
    levels,
    picks,
  }: {
    readonly levels?: Levels | undefined;
    readonly picks: { readonly filter: { readonly name: string } };
  },
): boolean => level === kept && levels?.[level] === picks.filter.name;
