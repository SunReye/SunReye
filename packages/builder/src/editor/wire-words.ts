// What the status line says of a Wire drag (ADR 31, #1023, #1024): the string or AC circuit a drag
// begun on a wired module names, and how many a drag left past the limit.
import { m } from "../paraglide/messages.js";
import type { View } from "./editor.ts";

/** The name of the string or circuit `view` names, in words. */
function namedOf({ wiring, named }: Pick<View, "wiring" | "named">): readonly string[] {
  const rows = [...(wiring?.strings ?? []), ...(wiring?.circuits ?? [])];
  const row = rows.find(({ id }) => id === named);

  return row === undefined ? [] : [m.editor_wire_named({ name: row.values.name })];
}

/** How many the last drag left, in words. */
function unfitOf({ unfit }: Pick<View, "unfit">): readonly string[] {
  if (unfit === undefined) return [];

  const { count, microInverter } = unfit;

  return [
    microInverter ? m.editor_wire_unfit_micro_inverters({ count }) : m.editor_wire_unfit({ count }),
  ];
}

/** What the status line says of Wire's last drag. */
export const wireWords = (view: Pick<View, "wiring" | "named" | "unfit">): readonly string[] => [
  ...namedOf(view),
  ...unfitOf(view),
];
