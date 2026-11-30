// AC circuits on the Strings level (ADR 34, #972, #973): each circuit with its colour, its count
// of micro-inverters, their modules in wiring order and the limits it and they are over, and the
// micro-inverters on no circuit, which the level's row selects, with theirs. Read from the engine
// alone.
import type {
  AcCircuitValues,
  Check,
  Element,
  Engine,
  Id,
  MicroInverterValues,
} from "@sunreye/scene";
import { distinct } from "./check-words.ts";
import { readKinds } from "./read-kinds.ts";
import { tintOf } from "./tints.ts";

export interface CircuitRow {
  readonly id: Id;
  readonly values: AcCircuitValues;
  readonly colour: string;
  /** How many micro-inverters it holds. */
  readonly count: number;
  /** Its micro-inverters' modules, in wiring order: Wire tints them and draws its order. */
  readonly modules: readonly Id[];
  /** The limits it and its micro-inverters are over, one line each; none where they are over none.
   * */
  readonly checks?: readonly Check[];
}

export interface Circuits {
  /** Every AC circuit, in id order. */
  readonly circuits: readonly CircuitRow[];
  /** The micro-inverters on no circuit, in id order. */
  readonly unwiredMicroInverters: readonly Id[];
  /** The limits they are over, one line each beside their row; none where they are over none. */
  readonly unwiredMicroInverterChecks?: readonly Check[];
}

/** The checks of `checks` whose first id is one of `ids`, each limit once. */
const linesOf = (checks: readonly Check[], ids: readonly Id[]): readonly Check[] =>
  distinct(checks.filter((check) => ids.includes(check.ids[0] ?? -1)));

/** `lines` as `{ checks }` where there are any, else nothing. */
const checked = (lines: readonly Check[]): { readonly checks?: readonly Check[] } =>
  lines.length === 0 ? {} : { checks: lines };

/** The AC circuits of `elements` and the micro-inverters on none, as `engine` reads them, with
 * the `checks` that concern them. */
export function circuitsOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  checks: readonly Check[] = [],
): Circuits {
  const read = readKinds(engine, elements, ["acCircuit", "microInverter"]);

  const micros: ReadonlyMap<Id, MicroInverterValues> = new Map(
    read.flatMap(([id, value]) => (value.kind === "microInverter" ? [[id, value] as const] : [])),
  );

  const modulesOf = (micro: Id): readonly Id[] => micros.get(micro)?.modules ?? [];

  const circuits = read.flatMap(
    ([id, values]): { readonly id: Id; readonly values: AcCircuitValues }[] =>
      values.kind === "acCircuit" ? [{ id, values }] : [],
  );

  const unwiredMicroInverters = read.flatMap(([id, value]) =>
    value.kind === "microInverter" && value.acCircuit === undefined ? [id] : [],
  );

  const unwiredLines = linesOf(checks, unwiredMicroInverters);

  return {
    circuits: circuits.flatMap(({ id, values }, at): CircuitRow[] => [
      {
        id,
        values,
        colour: tintOf(at),
        count: values.microInverters.length,
        modules: values.microInverters.flatMap(modulesOf),
        ...checked(linesOf(checks, [id])),
      },
    ]),
    unwiredMicroInverters,
    ...(unwiredLines.length > 0 && { unwiredMicroInverterChecks: unwiredLines }),
  };
}
