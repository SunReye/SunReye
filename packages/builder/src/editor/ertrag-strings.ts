// The strings the Ertrag level names (ADR 35 *Ertrag's pages*, #1028): each with its colour, as the
// Strings level shows it.
import type { Wiring } from "./strings.ts";

/** A string of the scene as the Ertrag page names it. */
export interface Named {
  readonly id: number;
  readonly name: string;
  readonly colour: string;
}

/** The strings of `wiring`, in id order; none where the level reads none. */
export const namedOf = (wiring: Pick<Wiring, "strings"> | undefined): readonly Named[] =>
  (wiring?.strings ?? []).map(({ id, values, colour }) => ({ id, name: values.name, colour }));
