// What the context menu's shape needs besides its entries (ADR 31 *The menu*, #1016): the groups
// its rows fall in, the key each row shows and the facts line under its title.
import type { Derived } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";
import { KEYS } from "./keys.ts";
import type { Choice, Item } from "./menu.ts";
import { shownNumber } from "./numbers.ts";
import { objectTitle } from "./row-words.ts";

/** The transforms come first, then an object's own actions, what is added, and the copy and the
 * removal last, Delete the very last. */
const TRANSFORMS: ReadonlySet<Choice> = new Set(["move", "rotate", "resize", "editShape"]);
const ENDING: readonly Choice[] = ["duplicate", "delete"];

/** Whether `action` adds an object: a ready roof or dormer, an opening, an obstacle, a device. */
const adds = (action: Choice): boolean =>
  action.startsWith("add.") || action.startsWith("roof.") || action.startsWith("dormer.");

function groupOf(action: Choice): 0 | 1 | 2 | 3 {
  if (TRANSFORMS.has(action)) return 0;

  if (ENDING.includes(action)) return 3;

  return adds(action) ? 2 : 1;
}

/** `items` in the menu's groups, each in its own order; a group with no row is left out. */
export function grouped(items: readonly Item[]): readonly (readonly Item[])[] {
  const groups: Item[][] = [[], [], [], []];

  for (const item of items) groups[groupOf(item.action)]?.push(item);

  // Duplicate before Delete, whatever order they came in.
  const ending: Item[] = [];

  for (const action of ENDING)
    for (const item of items) if (item.action === action) ending.push(item);

  groups[3] = ending;

  const kept: Item[][] = [];

  for (const group of groups) if (group.length > 0) kept.push(group);

  return kept;
}

/** The key that asks for `action`, as the row shows it; none where no key does. */
export function keyOf(action: Choice): string | undefined {
  for (const [chord, asked] of KEYS) {
    if (asked !== action) continue;

    const [key = "", ...held] = chord.split("+").toReversed();
    const name = key === "delete" ? m.editor_key_delete() : key.toUpperCase();

    return [...held.map(() => m.editor_key_mod()), name].join(" ");
  }

  return undefined;
}

const metres = (value: number): string => shownNumber(value, 2);

/** The one line of facts under a menu's title: what the engine answers of the object, none where
 * a kind has nothing to say here. */
export function factsOf(values?: Derived): string | undefined {
  if (values?.kind === "part")
    return m.editor_menu_facts_part({
      eave: metres(values.eaveHeight),
      ridge: metres(values.ridgeHeight),
    });

  if (values?.kind === "face")
    return m.editor_menu_facts_face({
      pitch: shownNumber(values.pitch, 0),
      area: shownNumber(values.area, 1),
    });

  if (values?.kind === "opening")
    return m.editor_menu_facts_size({ width: metres(values.width), height: metres(values.height) });

  if (values?.kind === "balcony")
    return m.editor_menu_facts_size({ width: metres(values.width), height: metres(values.depth) });

  return values?.kind === "obstacle"
    ? m.editor_menu_facts_height({ height: metres(values.obstacle.height) })
    : undefined;
}

/** What a menu is about: an object's list name over its facts. */
export interface Heading {
  readonly name: string;
  readonly facts?: string | undefined;
}

/** The title of the menu `view` shows: what the selection is called, over its facts. None on empty
 * ground, and none for a mode's own menu, which is about no object. */
export function headingOf({
  menu,
  inspected,
  listed,
}: Pick<View, "menu" | "inspected" | "listed">): Heading | undefined {
  if (menu?.about !== true || inspected.length === 0) return undefined;

  const [one, ...more] = inspected;

  return {
    name: objectTitle(inspected, listed),
    facts: more.length === 0 ? factsOf(one?.values) : undefined,
  };
}
