// The in-scene context menu (ADR 31 *Every action in the menu*, #923): the verbs for the
// selection whose modes are offered, each with why it cannot be done where it cannot. Specs that
// bring objects add their kinds to the verbs that take them (#909, #910).
import type { Code } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import type { Kind, Mode, Picked } from "./filter.ts";
import type { Dormered } from "./ready.ts";

/** What the menu offers for a selection. */
export type Verb = "move" | "rotate" | "resize" | "delete" | "properties";

/** Why a verb cannot be done: an engine's code, or one of the editor's own. */
export type Why = Code | "one_object";

/** What a menu item asks for: a verb on the selection, "Ansicht ausrichten" on an edge in the
 * Plan camera (ADR 32), or a ready dormer on a sloped roof face. */
export type Choice = Verb | "alignView" | Dormered;

export interface Item {
  readonly action: Choice;
  /** Where it cannot be done: why. */
  readonly why?: Why;
}

/** Open beside the pointer. */
export interface Menu {
  readonly at: Pixel;
  readonly items: readonly Item[];
}

/** In the menu's order. */
const VERBS: readonly Verb[] = ["move", "rotate", "resize", "delete", "properties"];

/** The kinds each verb takes, as the engine's operations take them (ADR 31 *Operations*). */
const TAKES: Record<Verb, readonly Kind[] | "any"> = {
  move: ["building", "part", "point"],
  rotate: ["building", "part", "point"],
  resize: ["building", "part"],
  delete: ["building", "part", "face", "edge", "point"],
  properties: "any",
};

/** Delete and Properties are Select's: they are always offered. */
const offered = (verb: Verb, modes: readonly Mode[]): boolean =>
  verb === "delete" || verb === "properties" || modes.includes(verb);

/** Why `verb` cannot be done on `selection`; none where it can. */
function whyNot(verb: Verb, selection: readonly Picked[]): Why | undefined {
  const takes = TAKES[verb];

  if (takes !== "any" && selection.some(({ kind }) => !takes.includes(kind))) return "wrong_kind";

  return verb === "resize" && selection.length > 1 ? "one_object" : undefined;
}

/** The items for `selection` where `modes` are offered; none for nothing selected. */
export function itemsFor(selection: readonly Picked[], modes: readonly Mode[]): readonly Item[] {
  if (selection.length === 0) return [];

  return VERBS.flatMap((action): Item[] => {
    if (!offered(action, modes)) return [];

    const why = whyNot(action, selection);

    return [why === undefined ? { action } : { action, why }];
  });
}
