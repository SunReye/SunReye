// The modules of the Strings level that no string holds (ADR 31, ADR 34, #971): those a module's
// own values give, but for the modules under a micro-inverter, which are in no string by design.
import type { Element, Engine, Id, ModuleValues } from "@sunreye/scene";
import { readKinds } from "./read-kinds.ts";

/** The modules among `elements` that `engine` reads as `kept`, in id order. */
export const modulesWhere = (
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  kept: (module: ModuleValues) => boolean,
): readonly Id[] =>
  readKinds(engine, elements, ["module"]).flatMap(([id, value]) => (kept(value) ? [id] : []));

/** The modules among `elements` that are under a micro-inverter, so in no string by design. */
const underMicroInverter = (
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
): ReadonlySet<Id> =>
  new Set(readKinds(engine, elements, ["microInverter"]).flatMap(([, value]) => value.modules));

/** The unwired modules among `elements`, as `engine` reads them, in id order: those under a
 * micro-inverter are in no string by design and are passed over (ADR 34). */
export function unwiredOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
): readonly Id[] {
  const micro = underMicroInverter(engine, elements);

  return modulesWhere(engine, elements, ({ string }) => string === undefined).filter(
    (id) => !micro.has(id),
  );
}
