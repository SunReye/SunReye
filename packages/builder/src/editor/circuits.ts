// AC circuits on the Strings level (ADR 34, #972): each circuit with its colour, its count of
// micro-inverters and their modules in wiring order, and the micro-inverters on no circuit,
// which the level's row selects. Read from the engine alone.
import type { AcCircuitValues, Element, Engine, Id } from "@sunreye/scene";
import { tintOf } from "./tints.ts";

export interface CircuitRow {
  readonly id: Id;
  readonly values: AcCircuitValues;
  readonly colour: string;
  /** How many micro-inverters it holds. */
  readonly count: number;
  /** Its micro-inverters' modules, in wiring order: Wire tints them and draws its order. */
  readonly modules: readonly Id[];
}

export interface Circuits {
  /** Every AC circuit, in id order. */
  readonly circuits: readonly CircuitRow[];
  /** The micro-inverters on no circuit, in id order. */
  readonly unwiredMicro: readonly Id[];
}

/** The AC circuits of `elements` and the micro-inverters on none, as `engine` reads them. */
export function circuitsOf(engine: Pick<Engine, "read">, elements: readonly Element[]): Circuits {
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

  return {
    circuits: circuits.map(({ id, values }, at) => ({
      id,
      values,
      colour: tintOf(at),
      count: values.microInverters.length,
      modules: values.microInverters.flatMap(modulesOf),
    })),
    unwiredMicro: ids.filter((id) => {
      const value = reading.derived.get(id);

      return value?.kind === "microInverter" && value.acCircuit === undefined;
    }),
  };
}
