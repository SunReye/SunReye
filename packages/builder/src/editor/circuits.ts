// AC circuits on the Strings level (ADR 34, #972, #973): each circuit with its colour, its count
// of micro-inverters, their modules in wiring order and the limits it and they are over, and the
// micro-inverters on no circuit, which the level's row selects, with theirs. Read from the engine
// alone.
import type { AcCircuitValues, Check, Element, Engine, Id } from "@sunreye/scene";
import { tintOf } from "./tints.ts";

export interface CircuitRow {
  readonly id: Id;
  readonly values: AcCircuitValues;
  readonly colour: string;
  /** How many micro-inverters it holds. */
  readonly count: number;
  /** Its micro-inverters' modules, in wiring order: Wire tints them and draws its order. */
  readonly modules: readonly Id[];
  /** The limits it and its micro-inverters are over, one line each; none where they are over none. */
  readonly checks?: readonly Check[];
}

export interface Circuits {
  /** Every AC circuit, in id order. */
  readonly circuits: readonly CircuitRow[];
  /** The micro-inverters on no circuit, in id order. */
  readonly unwiredMicro: readonly Id[];
  /** The limits they are over, one line each beside their row; none where they are over none. */
  readonly unwiredMicroChecks?: readonly Check[];
}

/** The checks of `checks` whose first id is `id`, each limit once: micro-inverters alike over the
 * same limit by the same figure make one line. */
function linesOf(checks: readonly Check[], id: Id): { readonly checks?: readonly Check[] } {
  const lines = checks.filter(
    (check, at) =>
      check.ids[0] === id &&
      checks.findIndex(
        (other) =>
          other.ids[0] === id &&
          other.code === check.code &&
          other.figure === check.figure &&
          other.limit === check.limit,
      ) === at,
  );

  return lines.length === 0 ? {} : { checks: lines };
}

/** The AC circuits of `elements` and the micro-inverters on none, as `engine` reads them, with
 * the `checks` that concern them. */
export function circuitsOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  checks: readonly Check[] = [],
): Circuits {
  const ids = elements.flatMap(({ id, kind }) =>
    kind === "acCircuit" || kind === "microInverter" ? [id] : [],
  );

  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return { circuits: [], unwiredMicro: [] };

  const modulesOf = (micro: Id): readonly Id[] => {
    const value = reading.derived.get(micro);

    return value?.kind === "microInverter" ? value.modules : [];
  };

  const circuits = ids.flatMap((id): { readonly id: Id; readonly values: AcCircuitValues }[] => {
    const values = reading.derived.get(id);

    return values?.kind === "acCircuit" ? [{ id, values }] : [];
  });

  const unwiredMicro = ids.filter((id) => {
    const value = reading.derived.get(id);

    return value?.kind === "microInverter" && value.acCircuit === undefined;
  });

  const unwiredLines = unwiredMicro.flatMap((id) => linesOf(checks, id).checks ?? []);

  return {
    circuits: circuits.flatMap(({ id, values }, at): CircuitRow[] => [
      {
        id,
        values,
        colour: tintOf(at),
        count: values.microInverters.length,
        modules: values.microInverters.flatMap(modulesOf),
        ...linesOf(checks, id),
      },
    ]),
    unwiredMicro,
    ...(unwiredLines.length > 0 && { unwiredMicroChecks: unwiredLines }),
  };
}
