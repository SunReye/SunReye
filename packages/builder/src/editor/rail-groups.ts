// What the mode rail shows (ADR 31 *The rail*, #1019): the groups of modes the filter in force
// offers, each named, with its key and, where the selection cannot take it, why, in the menu's
// words (#966).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the modes' icons are components. */
import type { Component } from "svelte";
import type { View } from "./editor.ts";
import type { Mode } from "./filter.ts";
import { KEYS } from "./keys.ts";
import { GROUPS } from "./modes-bar.ts";
import { worded } from "./words.ts";

export interface Railed {
  readonly mode: Mode;
  readonly name: string;
  readonly Icon: Component;
  /** The key that chooses it. */
  readonly key: string | undefined;
  /** Why the selection cannot take it; none where it can. */
  readonly reason: string | undefined;
}

/** The key of each mode; Select is what Esc comes back to. */
const KEY_OF = new Map<string, string>([
  ["select", "Esc"],
  ...[...KEYS].map(([key, action]) => [action, key.toUpperCase()] as const),
]);

/** The groups of modes `view`'s filter offers, none of them empty. */
export function railOf(view: Readonly<Pick<View, "modes" | "unavailable">>): Railed[][] {
  return GROUPS.map((group) =>
    group
      .filter(([mode]) => view.modes.includes(mode))
      .map(([mode, label, Icon]): Railed => {
        const why = view.unavailable[mode];

        return {
          mode,
          name: label(),
          Icon,
          key: KEY_OF.get(mode),
          reason: why === undefined ? undefined : worded(why),
        };
      }),
  ).filter((group) => group.length > 0);
}
