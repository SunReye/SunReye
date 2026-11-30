// The modules of the Strings level that no string holds (ADR 31, ADR 34, #971): those a module's
// own values give, but for the modules under a micro-inverter, which are in no string by design.
import type { Element, Engine, Id, ModuleValues } from "@sunreye/scene";

/** The modules among `elements` that `engine` reads as `kept`, in id order. */
export function modulesWhere(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  kept: (module: ModuleValues) => boolean,
): readonly Id[] {
  const modules = elements.flatMap(({ id, kind }) => (kind === "module" ? [id] : []));
  const reading = modules.length === 0 ? undefined : engine.read(modules);

  if (reading === undefined || "refused" in reading) return [];

  return modules.filter((id) => {
    const value = reading.derived.get(id);

    return value?.kind === "module" && kept(value);
  });
}

/** The modules among `elements` that are under a micro-inverter, so in no string by design. */
function underMicroInverter(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
): ReadonlySet<Id> {
  const ids = elements.flatMap(({ id, kind }) => (kind === "microInverter" ? [id] : []));
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return new Set();

  return new Set(
    [...reading.derived.values()].flatMap((value) =>
      value.kind === "microInverter" ? value.modules : [],
    ),
  );
}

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
