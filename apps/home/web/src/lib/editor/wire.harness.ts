// A roof with modules to wire (ADR 34, #960): two rows of three on the south face of
// `modules.harness`'s Satteldach, 15 to 17 from the left and over them 18 to 20, in field 14.
import type { Engine, Operation } from "@sunreye/scene";
import { bench, documentOf, type Benched } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
export const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

/** Where each module's middle shows, x and z seen from above. */
export const MIDDLES = {
  15: [2, 6.5],
  16: [3.15, 6.5],
  17: [4.3, 6.5],
  18: [2, 5.2],
  19: [3.15, 5.2],
  20: [4.3, 5.2],
} as const satisfies Record<number, readonly [number, number]>;

export const ROWS: readonly Operation[] = [
  ROOF,
  TYPED,
  row([2, 6.5], [4.4, 6.5]),
  row([2, 5.2], [4.4, 5.2]),
];

/** The Strings level opened on the two rows, after `more` ran: the Wire mode. */
export function wiring(
  more: readonly Operation[] = [],
  opening: Benched = {},
): ReturnType<typeof bench> {
  const benched = bench(documentOf(...ROWS, ...more), opening);

  benched.editor.act("level.strings");
  benched.calls.length = 0;

  return benched;
}

/** String `id`'s modules in wiring order. */
export function modulesOf(engine: Readonly<Engine>, id: number): readonly number[] | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "string" ? value.modules : undefined;
}
