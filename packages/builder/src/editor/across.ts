// Picking across levels (ADR 31 *A click picks the frontmost object*, #1018): what a click, a
// right click, a long press, a Shift-click, a box and the mouse over the canvas pick, and the
// level they land on, for a host with levels. Without levels a filter gates every pick.
import type { Element, Hit, Id } from "@sunreye/scene";
import { boxedKind, pickedBy, type Filter, type Mode, type Picked } from "./filter.ts";
import { frontmost, ownerOf, standingOf, type Standing } from "./landing.ts";
import { LEVELS, type Level, type Levels } from "./levels.ts";
import { isRoofKind, pickedAs } from "./roof-kinds.ts";

/** What picking reads of the surfaces. */
export interface Reach {
  readonly levels: Levels;
  /** The level the inspector is drilled into; none at its root. */
  readonly kept: () => Level | undefined;
  readonly mode: () => Mode;
  /** The inspector goes to `level`, the selection kept. */
  readonly go: (level: Level) => void;
}

/** What a hit on a roof item picks when the item is a window: the engine's hit says only "roof
 * item", and a window is the building's, a chimney the modules' (ADR 31, #1041). */
function windowOf(hit: Readonly<Hit>, element: Element | undefined): Picked | undefined {
  const of = element?.kind;
  const kind = isRoofKind(of) ? pickedAs(of) : undefined;

  return hit.kind === "roofItem" && kind === "roofWindow" ? { id: hit.id, kind } : undefined;
}

export class Across {
  #reach: Reach | undefined;
  readonly #elementOf: (id: Id) => Element | undefined;

  /** `elementOf` names what an id is, which tells a roof window from a chimney. */
  constructor(elementOf: (id: Id) => Element | undefined) {
    this.#elementOf = elementOf;
  }

  /** The host has levels: a click picks across them. */
  within(reach: Reach): void {
    this.#reach = reach;
  }

  /** What `hit` picks: the frontmost object where the click crosses levels, else what `filter`
   * lets pick. Added to a selection, only an object of the level in force. */
  pick(filter: Readonly<Filter>, hit: Readonly<Hit>, adding: boolean): Picked | undefined {
    const standing = this.#standing(filter);
    const window = windowOf(hit, this.#elementOf(hit.id));

    if (window !== undefined && !standing.crosses)
      return filter.pickable.includes("roofWindow") ? window : undefined;

    if (!standing.crosses) return pickedBy(filter, hit);

    const picked = window ?? frontmost(standing.level, hit);

    return adding && picked !== undefined && this.#away(standing, picked) ? undefined : picked;
  }

  /** The level `picked` is on where it is another than the one in force; none where it is not. */
  other(filter: Readonly<Filter>, picked: Picked): Level | undefined {
    const standing = this.#standing(filter);

    return this.#away(standing, picked) ? ownerOf(picked.kind, standing.level) : undefined;
  }

  /** `picked` was selected: the editor goes to the level that owns it. */
  land(filter: Readonly<Filter>, picked: Picked | undefined): void {
    const to = picked === undefined ? undefined : this.other(filter, picked);

    if (to !== undefined) this.#reach?.go(to);
  }

  /** What a box selects: what the level in force owns. */
  boxed(filter: Readonly<Filter>): "part" | "face" | undefined {
    const { level } = this.#standing(filter);

    if (this.#reach === undefined || level === "ertrag") return boxedKind(filter);

    if (level === "buildings") return "part";

    return level === "modules" ? "face" : undefined;
  }

  #away({ crosses, level }: Standing, picked: Picked): boolean {
    return crosses && ownerOf(picked.kind, level) !== level;
  }

  /** The level in force while its filter is, else the first level that puts the filter in force:
   * one the host chose by itself. */
  #standing(filter: Readonly<Filter>): Standing {
    const reach = this.#reach;

    if (reach === undefined) return standingOf(undefined, "select");

    const { levels } = reach;
    const kept = reach.kept();

    return standingOf(
      kept !== undefined && levels[kept] === filter.name
        ? kept
        : Object.values(LEVELS).find((level) => levels[level] === filter.name),
      reach.mode(),
    );
  }
}
