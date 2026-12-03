// The editor's keys (ADR 31): each chord and what it asks for. A key works only where its action
// does: a mode's in a filter that offers it.
import { edits, type Filter, type Mode, type Picked } from "./filter.ts";
import { duplicates, offered, roofKept, unavailableOf, type Choice } from "./menu.ts";
import type { Grounded } from "./menu.ts";
import { isJoining, type Joining } from "./joining.ts";
import type { Surfaced } from "./surfaces.ts";
import type { Modifiers } from "./mode.ts";
import type { WireAction } from "./wire-actions.ts";

export { isWireAction, type WireAction } from "./wire-actions.ts";

/** Where an action was chosen: an open menu, or the next step's chip. */
export type ChosenFrom = "menu" | "next";

/** What a menu item, a button or a key asks for: a mode by its name, a menu's choice, Gebäude
 * zeichnen's answer, Save, or a step through the history. */
export type Action =
  | Mode
  | Choice
  | Surfaced
  | Toggle
  | WireAction
  | Joining
  | "save"
  | "undo"
  | "redo"
  | Clipboard;

/** Ctrl or Cmd with C and V: the selection copied, and added again as Duplicate adds it. */
export type Clipboard = "copy" | "paste";

/** The mode bar's toggles: Mehrfach stands for Shift, Snap for Alt (ADR 31 *Touch*). */
export type Toggle = "multiple" | "snap";

export const isToggle = (action: string): action is Toggle =>
  action === "multiple" || action === "snap";

/** The actions the history takes: one step each, but Copy, which only holds the selection. */
const STEPS = ["undo", "redo", "delete", "duplicate", "copy", "paste"] as const;

export type Step = (typeof STEPS)[number];

export const isStep = (action: string): action is Step => STEPS.some((step) => step === action);

/** A key going down. */
export interface KeyInput {
  /** As the browser names it: `b`, `Escape`. */
  readonly key: string;
  readonly modifiers: Modifiers;
}

/** What each key asks for (ADR 31), by its chord: Ctrl or Cmd is `mod+`. */
export const KEYS = new Map<string, Action | "back">([
  ["escape", "back"],
  ["m", "move"],
  ["r", "rotate"],
  ["s", "resize"],
  ["e", "editShape"],
  ["l", "line"],
  ["b", "rectangle"],
  ["f", "roofFromLines"],
  ["p", "layRow"],
  ["w", "wire"],
  ["enter", "confirm"],
  ["delete", "delete"],
  ["backspace", "delete"],
  ["mod+d", "duplicate"],
  ["mod+c", "copy"],
  ["mod+v", "paste"],
  ["mod+s", "save"],
  ["mod+z", "undo"],
  ["mod+shift+z", "redo"],
  ["mod+y", "redo"],
]);

/** A key's chord: its name in lower case behind the modifiers held, Shift only beside Ctrl. */
export function chordOf({
  key,
  modifiers: { ctrl, alt, meta, shift },
}: Readonly<KeyInput>): string {
  const mod = ctrl || meta;

  return `${mod ? "mod+" : ""}${alt ? "alt+" : ""}${mod && shift ? "shift+" : ""}${key.toLowerCase()}`;
}

/** What an action is asked of: the filter in force, what is selected and what is copied. */
export interface Asked {
  readonly filter: Pick<Filter, "pickable" | "edits">;
  readonly picked: readonly Picked[];
  readonly copied: readonly Picked[];
  /** Whether a picked element stands on the ground. */
  readonly grounded?: Grounded;
}

/** The actions that are done to the selection, and need one. */
const ON_SELECTION: ReadonlySet<Exclude<Action, Viewing>> = new Set([
  "delete",
  "properties",
  "duplicate",
  "copy",
]);

/** What the menu asks of the cameras: Ansicht ausrichten, and a roof face's Dachansicht. */
export type Viewing = "alignView" | "roofView";

export const isViewing = (action: string): action is Viewing =>
  action === "alignView" || action === "roofView";

/** What the controller's modes and steps take: neither the cameras' nor the surfaces'. */
export type Taken = Exclude<Action, Viewing | Surfaced | Toggle | WireAction>;

/** Whether `action` can be asked for where `modes` are built: a mode the filter offers, a verb
 * on a selection, the history always. The surfaces offer their own. */
export function offers(
  action: Taken,
  modes: readonly Mode[],
  { filter, picked, copied, grounded }: Readonly<Asked>,
): boolean {
  if (action === "undo" || action === "redo") return true;

  if (isJoining(action)) return modes.includes("rectangle");

  // Copy and paste go where Duplicate does.
  const as = action === "copy" || action === "paste" ? "duplicate" : action;

  if (!offered(as, modes, filter.pickable)) return false;

  if (action === "paste") return copied.length > 0;

  if (picked.length === 0) return !ON_SELECTION.has(action);

  return as === "duplicate" ? duplicates(picked) : takes(action, picked, modes, filter, grounded);
}

/** Whether `action` takes `picked`: a mode the selection cannot take is greyed on the rail and
 * Delete is shown with its reason where the filter does not take roof faces, and their keys do
 * nothing; a filter that edits nothing deletes nothing (ADR 31). */
function takes(
  action: Taken,
  picked: readonly Picked[],
  modes: readonly Mode[],
  { pickable, ...filter }: Pick<Filter, "pickable" | "edits">,
  grounded?: Grounded,
): boolean {
  if (Object.hasOwn(unavailableOf(picked, { modes, pickable }, grounded), action)) return false;

  return action !== "delete" || (edits(filter) && !roofKept(picked, pickable));
}
