// What the context menu shows besides its entries (ADR 31 *The menu*, #1016): the key each row
// shows and the facts line under its title.
import type { Derived } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";
import { KEYS } from "./keys.ts";
import type { Choice } from "./menu.ts";
import { shownNumber } from "./numbers.ts";
import { objectTitle } from "./row-words.ts";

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

/** A roof's facts: a part's heights, a face's pitch and area. */
function roofFacts(values: Derived): string | undefined {
  if (values.kind === "part")
    return m.editor_menu_facts_part({
      eave: metres(values.eaveHeight),
      ridge: metres(values.ridgeHeight),
    });

  return values.kind === "face"
    ? m.editor_menu_facts_face({
        pitch: shownNumber(values.pitch, 0),
        area: shownNumber(values.area, 1),
      })
    : undefined;
}

/** What stands on a wall or the ground: its size, or an obstacle's height. */
function sizeFacts(values: Derived): string | undefined {
  if (values.kind === "opening")
    return m.editor_menu_facts_size({ width: metres(values.width), height: metres(values.height) });

  if (values.kind === "balcony")
    return m.editor_menu_facts_size({ width: metres(values.width), height: metres(values.depth) });

  return values.kind === "obstacle"
    ? m.editor_menu_facts_height({ height: metres(values.obstacle.height) })
    : undefined;
}

/** The one line of facts under a menu's title: what the engine answers of the object, none where
 * a kind has nothing to say here. */
export function factsOf(values?: Derived): string | undefined {
  if (values?.kind === "string") return m.editor_string_modules({ count: values.modules.length });

  return values === undefined ? undefined : (roofFacts(values) ?? sizeFacts(values));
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
