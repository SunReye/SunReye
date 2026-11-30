// Optimizers in the editor (ADR 34, #969): the document's optimizer types and the library's others,
// the modules under an optimizer, each drawn with a marker, and what one module's or optimizer's
// page offers: its optimizer and the types it may take.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Derived, Element, Engine, Id, OptimizerType } from "@sunreye/scene";
import type { Inspected } from "./picking.ts";
import type { Picks } from "./picks.ts";

/** A document's optimizer type: its maker and model, and how many modules it serves. */
export interface TypeRow {
  readonly id: Id;
  readonly name: string;
  readonly served: number;
}

/** One module's optimizer, or one optimizer's own, and the types it may take. */
export interface Optimized {
  /** None for a module without one. */
  readonly optimizer?: Id;
  readonly type?: Id;
  /** The types serving as many modules as it has: one, for a module without one. */
  readonly types: readonly TypeRow[];
}

export interface Optimizing {
  readonly types: readonly TypeRow[];
  /** The library's optimizer types the document has none of by maker and model, each once: on
   * the Modules level. */
  readonly library: readonly OptimizerType[];
  /** The modules under an optimizer. */
  readonly marked: readonly Id[];
  /** The one module or optimizer selected; none for anything else. */
  readonly one?: Optimized;
}

export interface Optimizable {
  readonly engine: Pick<Engine, "read">;
  /** The library's optimizer types: the catalogue's. */
  readonly optimizers?: readonly OptimizerType[] | undefined;
}

type Values<Kind extends Derived["kind"]> = Extract<Derived, { readonly kind: Kind }>;

const NONE: ReadonlyMap<Id, Derived> = new Map();

const NAMED = (type: Pick<OptimizerType, "maker" | "model">): string =>
  `${type.maker} ${type.model}`;

/** What is shown of optimizers, made again only once the elements, the selection or the level
 * changed, and never while a drag runs, whose previews would read the elements at every one. */
export class Optimizers {
  readonly #reach: Optimizable;
  readonly #picks: Picks;
  readonly #running: () => boolean;
  #of: readonly unknown[] = [];
  #shown: Optimizing = { types: [], library: [], marked: [] };

  constructor(reach: Optimizable, picks: Picks, running: () => boolean) {
    this.#reach = reach;
    this.#picks = picks;
    this.#running = running;
  }

  /** On the Modules level where `modules`. Made first as the scene opens, before a drag can run. */
  shown(modules: boolean): Optimizing {
    if (this.#of.length > 0 && this.#running()) return this.#shown;

    const { elements } = this.#picks.known;
    const { inspected } = this.#picks.shown;
    const of = [elements, inspected, modules];

    if (of.some((each, at) => each !== this.#of[at])) {
      this.#of = of;
      this.#shown = this.#made(elements, inspected, modules);
    }

    return this.#shown;
  }

  #made(
    elements: readonly Element[],
    inspected: readonly Inspected[],
    modules: boolean,
  ): Optimizing {
    const ids = elements.flatMap(({ id, kind }) =>
      kind === "optimizerType" || kind === "optimizer" ? [id] : [],
    );

    const reading = ids.length === 0 ? undefined : this.#reach.engine.read(ids);
    const values = reading === undefined || "refused" in reading ? NONE : reading.derived;
    const { types, optimizers } = rowsOf(ids, values);
    const one = oneOf(inspected, optimizers, types);

    return {
      types,
      library: modules ? libraryOf(this.#reach.optimizers ?? [], types) : [],
      marked: optimizers.flatMap(({ modules: under }) => under),
      ...(one !== undefined && { one }),
    };
  }
}

type Held = Values<"optimizer"> & { readonly id: Id };

interface Rows {
  readonly types: TypeRow[];
  readonly optimizers: Held[];
}

/** The optimizer types and the optimizers among `ids`, as `values` reads them. */
function rowsOf(ids: readonly Id[], values: ReadonlyMap<Id, Derived>): Rows {
  const types: TypeRow[] = [];
  const optimizers: Held[] = [];

  for (const id of ids) {
    const value = values.get(id);

    if (value?.kind === "optimizerType")
      types.push({ id, name: NAMED(value.datasheet), served: value.datasheet.modulesServed });
    else if (value?.kind === "optimizer") optimizers.push({ ...value, id });
  }

  return { types, optimizers };
}

/** The library's types the document has none of by maker and model, each once. */
const libraryOf = (library: readonly OptimizerType[], types: readonly TypeRow[]): OptimizerType[] =>
  library.filter(
    (type, at, all) =>
      all.findIndex((other) => NAMED(other) === NAMED(type)) === at &&
      !types.some(({ name }) => name === NAMED(type)),
  );

/** The one module or optimizer `inspected`, among `optimizers`, and the `types` it may take. */
function oneOf(
  inspected: readonly Inspected[],
  optimizers: readonly Held[],
  types: readonly TypeRow[],
): Optimized | undefined {
  const [one, ...more] = inspected;

  if (one === undefined || more.length > 0) return undefined;

  const optimizer = optimizers.find(({ id, modules }) =>
    one.kind === "optimizer" ? id === one.id : one.kind === "module" && modules.includes(one.id),
  );

  if (optimizer === undefined && one.kind !== "module") return undefined;

  const served = optimizer?.modules.length ?? 1;
  const taken = types.filter((type) => type.served === served);

  return optimizer === undefined
    ? { types: taken }
    : { optimizer: optimizer.id, type: optimizer.type, types: taken };
}
