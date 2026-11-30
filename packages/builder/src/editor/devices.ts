// Optimizers and micro-inverters in the editor (ADR 34, #969, #971): the document's device types
// and the library's others, the modules under a device, each drawn with a marker of its kind, and
// what one module's or device's page offers: its device and the types it may take.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's picks change in place. */
import type { Element, Engine, Id, MicroInverterType, OptimizerType } from "@sunreye/scene";
import type { Inspected } from "./picking.ts";
import type { Picks } from "./picks.ts";
import { readKinds, type ReadAs } from "./read-kinds.ts";

/** The kinds of device a module can be under. */
export type DeviceKind = "optimizer" | "microInverter";

/** A document's device type: its maker and model, and how many modules it serves. */
export interface TypeRow {
  readonly id: Id;
  readonly name: string;
  readonly served: number;
}

/** One module's device of a kind, or one device's own, and the types of its kind it may take. */
export interface Held {
  /** None for a module without one. */
  readonly device?: Id;
  readonly type?: Id;
  /** The types serving as many modules as it has (one, for a module without a device): none
   * where a device of the other kind is on it. */
  readonly types: readonly TypeRow[];
}

export type DevicesHeld = { readonly [Kind in DeviceKind]: Held };

/** Each kind's datasheet. */
export interface Sheets {
  readonly optimizer: OptimizerType;
  readonly microInverter: MicroInverterType;
}

/** One kind's types in the document, the library's others and the modules under one. */
export interface KindShown<Type> {
  readonly types: readonly TypeRow[];
  /** The library's types the document has none of by maker and model, each once: on the
   * Modules level. */
  readonly library: readonly Type[];
  /** The modules under one. */
  readonly marked: readonly Id[];
}

export type DevicesShown = { readonly [Kind in DeviceKind]: KindShown<Sheets[Kind]> } & {
  /** The one module, optimizer or micro-inverter selected; none for anything else. */
  readonly one?: DevicesHeld;
};

export interface DeviceReach {
  readonly engine: Pick<Engine, "read">;
  /** The library's optimizer types: the catalogue's. */
  readonly optimizers?: readonly OptimizerType[] | undefined;
  /** The library's micro-inverter types: the catalogue's. */
  readonly microInverters?: readonly MicroInverterType[] | undefined;
}

const NAMED = (type: Pick<OptimizerType, "maker" | "model">): string =>
  `${type.maker} ${type.model}`;

const KINDS = ["optimizerType", "optimizer", "microInverterType", "microInverter"] as const;

const EMPTY: KindShown<never> = { types: [], library: [], marked: [] };

/** What is shown of optimizers and micro-inverters, made again only once the elements, the
 * selection or the level changed, and never while a drag runs, whose previews would read the
 * elements at every one. */
export class Devices {
  readonly #reach: DeviceReach;
  readonly #picks: Picks;
  readonly #running: () => boolean;
  #of: readonly unknown[] = [];
  #shown: DevicesShown = { optimizer: EMPTY, microInverter: EMPTY };

  constructor(reach: DeviceReach, picks: Picks, running: () => boolean) {
    this.#reach = reach;
    this.#picks = picks;
    this.#running = running;
  }

  /** On the Modules level where `modules`. Made first as the scene opens, before a drag can run. */
  shown(modules: boolean): DevicesShown {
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
  ): DevicesShown {
    const rows = rowsOf(readKinds(this.#reach.engine, elements, KINDS));
    const one = oneOf(inspected, rows);

    const shown = <Type extends Pick<OptimizerType, "maker" | "model">>(
      kind: DeviceKind,
      library: readonly Type[] | undefined,
    ): KindShown<Type> => ({
      types: rows[kind].types,
      library: modules ? libraryOf(library ?? [], rows[kind].types) : [],
      marked: rows[kind].devices.flatMap(({ modules: under }) => under),
    });

    return {
      optimizer: shown("optimizer", this.#reach.optimizers),
      microInverter: shown("microInverter", this.#reach.microInverters),
      ...(one !== undefined && { one }),
    };
  }
}

type Device = { readonly id: Id; readonly type: Id; readonly modules: readonly Id[] };

type Rows = { readonly [Kind in DeviceKind]: { types: TypeRow[]; devices: Device[] } };

/** The device type `value` is, as a row. */
const typeRow = (
  id: Id,
  { datasheet }: { readonly datasheet: Pick<OptimizerType, "maker" | "model" | "modulesServed"> },
): TypeRow => ({ id, name: NAMED(datasheet), served: datasheet.modulesServed });

/** The device types and the devices `read`. */
function rowsOf(read: readonly (readonly [Id, ReadAs<(typeof KINDS)[number]>])[]): Rows {
  const rows: Rows = {
    optimizer: { types: [], devices: [] },
    microInverter: { types: [], devices: [] },
  };

  for (const [id, value] of read)
    if (value.kind === "optimizerType") rows.optimizer.types.push(typeRow(id, value));
    else if (value.kind === "optimizer") rows.optimizer.devices.push({ ...value, id });
    else if (value.kind === "microInverterType") rows.microInverter.types.push(typeRow(id, value));
    else rows.microInverter.devices.push({ ...value, id });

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

/** The device of `kind` `one` is, or is the module of, among `devices`. */
const deviceOf = (
  one: Inspected,
  kind: DeviceKind,
  devices: readonly Device[],
): Device | undefined =>
  devices.find(({ id, modules }) =>
    one.kind === kind ? id === one.id : one.kind === "module" && modules.includes(one.id),
  );

/** The types serving `served` modules. */
const serving = (types: readonly TypeRow[], served: number): TypeRow[] =>
  types.filter((type) => type.served === served);

/** What a module's or device's page knows of its device of one kind and the types it may take:
 * none of them where `other`, a device of the other kind, is on it. */
const held = (
  device: Device | undefined,
  other: Device | undefined,
  types: readonly TypeRow[],
): Held => {
  const served = (device ?? other)?.modules.length ?? 1;

  return {
    ...(device !== undefined && { device: device.id, type: device.type }),
    types: other === undefined ? serving(types, served) : [],
  };
};

/** The one module, optimizer or micro-inverter `inspected`, and the types it may take. */
function oneOf(inspected: readonly Inspected[], rows: Rows): DevicesHeld | undefined {
  const [one, ...more] = inspected;

  if (one === undefined || more.length > 0) return undefined;

  const optimizer = deviceOf(one, "optimizer", rows.optimizer.devices);
  const micro = deviceOf(one, "microInverter", rows.microInverter.devices);

  return optimizer === undefined && micro === undefined && one.kind !== "module"
    ? undefined
    : {
        optimizer: held(optimizer, micro, rows.optimizer.types),
        microInverter: held(micro, optimizer, rows.microInverter.types),
      };
}
