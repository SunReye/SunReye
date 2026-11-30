// Optimizers and micro-inverters in the editor (ADR 34, #969, #971): the document's device types
// and the library's others, the modules under a device, each drawn with a marker of its kind, and
// what one module's or device's page offers: its device and the types it may take.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type {
  Derived,
  Element,
  Engine,
  Id,
  MicroInverterType,
  OptimizerType,
} from "@sunreye/scene";
import type { Inspected } from "./picking.ts";
import type { Picks } from "./picks.ts";

/** A document's device type: its maker and model, and how many modules it serves. */
export interface TypeRow {
  readonly id: Id;
  readonly name: string;
  readonly served: number;
}

/** One module's device, or one device's own, and the types it may take. */
export interface Optimized {
  /** None for a module without an optimizer. */
  readonly optimizer?: Id;
  readonly type?: Id;
  /** None for a module without a micro-inverter. */
  readonly micro?: Id;
  readonly microType?: Id;
  /** The optimizer types serving as many modules as it has (one, for a module without a device):
   * none where a micro-inverter is on it. */
  readonly types: readonly TypeRow[];
  /** The micro-inverter types serving as many: none where an optimizer is on it. */
  readonly microTypes: readonly TypeRow[];
}

export interface Optimizing {
  readonly types: readonly TypeRow[];
  /** The library's optimizer types the document has none of by maker and model, each once: on
   * the Modules level. */
  readonly library: readonly OptimizerType[];
  /** The modules under an optimizer. */
  readonly marked: readonly Id[];
  readonly microTypes: readonly TypeRow[];
  readonly microLibrary: readonly MicroInverterType[];
  /** The modules under a micro-inverter. */
  readonly microMarked: readonly Id[];
  /** The one module, optimizer or micro-inverter selected; none for anything else. */
  readonly one?: Optimized;
}

export interface Optimizable {
  readonly engine: Pick<Engine, "read">;
  /** The library's optimizer types: the catalogue's. */
  readonly optimizers?: readonly OptimizerType[] | undefined;
  /** The library's micro-inverter types: the catalogue's. */
  readonly microInverters?: readonly MicroInverterType[] | undefined;
}

const NONE: ReadonlyMap<Id, Derived> = new Map();

const NAMED = (type: Pick<OptimizerType, "maker" | "model">): string =>
  `${type.maker} ${type.model}`;

const KINDS: ReadonlySet<string> = new Set([
  "optimizerType",
  "optimizer",
  "microInverterType",
  "microInverter",
]);

/** What is shown of optimizers and micro-inverters, made again only once the elements, the
 * selection or the level changed, and never while a drag runs, whose previews would read the
 * elements at every one. */
export class Optimizers {
  readonly #reach: Optimizable;
  readonly #picks: Picks;
  readonly #running: () => boolean;
  #of: readonly unknown[] = [];
  #shown: Optimizing = {
    types: [],
    library: [],
    marked: [],
    microTypes: [],
    microLibrary: [],
    microMarked: [],
  };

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
    const ids = elements.flatMap(({ id, kind }) => (KINDS.has(kind) ? [id] : []));

    const reading = ids.length === 0 ? undefined : this.#reach.engine.read(ids);
    const values = reading === undefined || "refused" in reading ? NONE : reading.derived;
    const rows = rowsOf(ids, values);
    const one = oneOf(inspected, rows);

    return {
      types: rows.types,
      library: modules ? libraryOf(this.#reach.optimizers ?? [], rows.types) : [],
      marked: rows.optimizers.flatMap(({ modules: under }) => under),
      microTypes: rows.microTypes,
      microLibrary: modules ? libraryOf(this.#reach.microInverters ?? [], rows.microTypes) : [],
      microMarked: rows.micros.flatMap(({ modules: under }) => under),
      ...(one !== undefined && { one }),
    };
  }
}

type Device = { readonly id: Id; readonly type: Id; readonly modules: readonly Id[] };

interface Rows {
  readonly types: TypeRow[];
  readonly optimizers: Device[];
  readonly microTypes: TypeRow[];
  readonly micros: Device[];
}

/** The device type `value` is, as a row. */
const typeRow = (
  id: Id,
  { datasheet }: { readonly datasheet: Pick<OptimizerType, "maker" | "model" | "modulesServed"> },
): TypeRow => ({ id, name: NAMED(datasheet), served: datasheet.modulesServed });

/** Files `value`, the one `id` reads as, among `rows`. */
function filed(rows: Rows, id: Id, value: Derived): void {
  if (value.kind === "optimizerType") rows.types.push(typeRow(id, value));
  else if (value.kind === "optimizer") rows.optimizers.push({ ...value, id });
  else if (value.kind === "microInverterType") rows.microTypes.push(typeRow(id, value));
  else if (value.kind === "microInverter") rows.micros.push({ ...value, id });
}

/** The device types and the devices among `ids`, as `values` reads them. */
function rowsOf(ids: readonly Id[], values: ReadonlyMap<Id, Derived>): Rows {
  const rows: Rows = { types: [], optimizers: [], microTypes: [], micros: [] };

  for (const id of ids) {
    const value = values.get(id);

    if (value !== undefined) filed(rows, id, value);
  }

  return rows;
}

/** The library's types the document has none of by maker and model, each once. */
const libraryOf = <Type extends Pick<OptimizerType, "maker" | "model">>(
  library: readonly Type[],
  types: readonly TypeRow[],
): Type[] =>
  library.filter(
    (type, at, all) =>
      all.findIndex((other) => NAMED(other) === NAMED(type)) === at &&
      !types.some(({ name }) => name === NAMED(type)),
  );

/** The device `one` is, or is the module of, among `devices`. */
const deviceOf = (one: Inspected, kind: string, devices: readonly Device[]): Device | undefined =>
  devices.find(({ id, modules }) =>
    one.kind === kind ? id === one.id : one.kind === "module" && modules.includes(one.id),
  );

/** The types serving `served` modules. */
const serving = (types: readonly TypeRow[], served: number): TypeRow[] =>
  types.filter((type) => type.served === served);

/** What a module's or device's page knows of its device of one kind: none, or its id and type. */
const held = (device: Device | undefined, id: "optimizer" | "micro"): Partial<Optimized> =>
  device === undefined
    ? {}
    : id === "optimizer"
      ? { optimizer: device.id, type: device.type }
      : { micro: device.id, microType: device.type };

/** What the page of a module or device holding `optimizer` or `micro` offers. */
function offered(rows: Rows, optimizer: Device | undefined, micro: Device | undefined): Optimized {
  const served = (optimizer ?? micro)?.modules.length ?? 1;

  return {
    ...held(optimizer, "optimizer"),
    ...held(micro, "micro"),
    types: micro === undefined ? serving(rows.types, served) : [],
    microTypes: optimizer === undefined ? serving(rows.microTypes, served) : [],
  };
}

/** The one module, optimizer or micro-inverter `inspected`, and the types it may take. */
function oneOf(inspected: readonly Inspected[], rows: Rows): Optimized | undefined {
  const [one, ...more] = inspected;

  if (one === undefined || more.length > 0) return undefined;

  const optimizer = deviceOf(one, "optimizer", rows.optimizers);
  const micro = deviceOf(one, "microInverter", rows.micros);

  return optimizer === undefined && micro === undefined && one.kind !== "module"
    ? undefined
    : offered(rows, optimizer, micro);
}
