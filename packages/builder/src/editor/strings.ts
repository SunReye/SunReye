// The Strings level (ADR 34, ADR 35 *The Strings group*, #959): each inverter, under it each MPPT
// input, under each input its strings with colour and module count; strings on no input apart,
// "ohne Eingang"; beside them the AC circuits (#972). It is the layout form too: a string without
// placed modules takes a typed count, tilt and azimuth. Read from the engine alone: the document is
// the one writer of strings.
import type {
  Check,
  Element,
  Engine,
  Id,
  ProfileLimits,
  RailingSide,
  StringValues,
} from "@sunreye/scene";
import { distinct } from "./check-words.ts";
import { circuitsOf, type Circuits } from "./circuits.ts";
import { readKinds } from "./read-kinds.ts";
import { tintOf } from "./tints.ts";
import { unwiredOf } from "./unwired.ts";

/** An inverter the host hands the editor: one of the plant's devices, a pending one included,
 * and its profile's limits where it has a profile. */
export interface Inverter {
  readonly id: number;
  readonly name: string;
  readonly limits?: ProfileLimits;
}

/** The inputs offered where neither the inverter's type nor its profile lists any (ADR 35). */
const UNLISTED_INPUTS = 16;

export interface StringRow {
  readonly id: Id;
  readonly values: StringValues;
  readonly colour: string;
  /** Its placed modules', else its typed count; none typed yet. */
  readonly count?: number;
  /** The limits it is over, one line each beside it (ADR 34); none where it is over none. */
  readonly checks?: readonly Check[];
}

export interface InputRow {
  /** From 1. */
  readonly input: number;
  readonly strings: readonly StringRow[];
  /** The limits its strings in parallel are over together; none where they are over none. */
  readonly checks?: readonly Check[];
}

export interface InverterRow {
  readonly device: number;
  readonly name: string;
  /** Its inputs from 1, and any further one a string names. */
  readonly inputs: readonly InputRow[];
}

/** A module type of the document, by its datasheet's name. */
export interface TypeName {
  readonly id: Id;
  readonly name: string;
}

export interface Wiring extends Circuits {
  readonly inverters: readonly InverterRow[];
  /** The strings on no inverter or no input. */
  readonly onNoInput: readonly StringRow[];
  /** Every string, in id order. */
  readonly strings: readonly StringRow[];
  /** What a string may be wired to: each inverter and how many inputs it has. */
  readonly devices: readonly {
    readonly id: number;
    readonly name: string;
    readonly inputs: number;
  }[];
  /** The document's module types a string may be of. */
  readonly types: readonly TypeName[];
  /** The modules in no string, in id order: the level's last row counts and selects them. */
  readonly unwired: readonly Id[];
  /** The optimizers on modules in no string, in id order: a row of their own counts them. */
  readonly unstrungOptimizers: readonly Id[];
  /** The limits they are over, one line each beside their row; none where they are over none. */
  readonly unstrungOptimizerChecks?: readonly Check[];
  /** The roof faces that hold modules in no string, each with how many: auto-stringing's. */
  readonly unwiredFaces: readonly FaceCount[];
  /** The string picked: Wire offers it first. */
  readonly picked?: Id;
}

/** The profile limits of `inverters`, as the engine takes them by device. */
export const limitsOf = (inverters: readonly Inverter[]): Readonly<Record<number, ProfileLimits>> =>
  Object.fromEntries(
    inverters.flatMap(({ id, limits }) => (limits === undefined ? [] : [[id, limits] as const])),
  );

/** The checks that concern an input and the strings in parallel on it, not one string. */
const INPUT_CHECKS: ReadonlySet<Check["code"]> = new Set([
  "over_maximum_current",
  "unequal_strings",
]);

/** `checks` as `{ checks }` where there are any, else nothing. */
const checked = (checks: readonly Check[]): { readonly checks?: readonly Check[] } =>
  checks.length === 0 ? {} : { checks };

/** The strings of `elements` as `engine` reads them, each tinted by its place and with the
 * `checks` that concern it alone. */
function rowsOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  checks: readonly Check[],
): readonly StringRow[] {
  const ids = elements.flatMap(({ id, kind }) => (kind === "string" ? [id] : []));
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  return ids.flatMap((id, at): StringRow[] => {
    const values =
      reading === undefined || "refused" in reading ? undefined : reading.derived.get(id);

    if (values?.kind !== "string") return [];

    const count = values.modules.length > 0 ? values.modules.length : values.count;

    return [
      {
        id,
        values,
        colour: tintOf(at),
        ...(count !== undefined && { count }),
        ...checked(
          distinct(checks.filter((check) => !INPUT_CHECKS.has(check.code) && check.ids[0] === id)),
        ),
      },
    ];
  });
}

/** Each device of the host's `inverters`, then each other a string of `named` names, by its id,
 * with how many inputs it has. */
function devicesOf(
  engine: Pick<Engine, "inputs">,
  inverters: readonly Inverter[],
  named: readonly number[],
): Wiring["devices"] {
  const unhanded = named.filter((id) => !inverters.some((inverter) => inverter.id === id));

  const all = [
    ...inverters.map(({ id, name }) => [id, name] as const),
    ...unhanded.map((id) => [id, String(id)] as const),
  ];

  return all.map(([id, name]) => ({ id, name, inputs: engine.inputs(id) ?? UNLISTED_INPUTS }));
}

/** `row` with the `over` limits its strings in parallel are over, where there are any. */
const inputRow = (row: InputRow, over: readonly Check[]): InputRow =>
  over.length === 0 ? row : { ...row, checks: over };

/** Inverter `device`'s inputs from 1, and any further one a string names, each with its strings. */
function inputsOf(
  strings: readonly StringRow[],
  { id, inputs }: Wiring["devices"][number],
  checks: readonly Check[],
): readonly InputRow[] {
  const own = strings.filter(({ values }) => values.device === id);

  const beyond = own.flatMap(({ values }) =>
    values.input !== undefined && values.input > inputs ? [values.input] : [],
  );

  const numbers = [...Array.from({ length: inputs }, (_, at) => at + 1), ...new Set(beyond)];

  return numbers.map((input) =>
    inputRow(
      { input, strings: own.filter(({ values }) => values.input === input) },
      checks.filter(
        (check) => INPUT_CHECKS.has(check.code) && check.device === id && check.input === input,
      ),
    ),
  );
}

/** The Strings level of the scene `engine` holds, listed as `elements`, over the host's
 * `inverters`; an inverter a string names that the host does not is listed by its id. */
export function wiringOf(
  engine: Pick<Engine, "read" | "inputs" | "check">,
  elements: readonly Element[],
  inverters: readonly Inverter[],
): Wiring {
  const checks = engine.check();
  const strings = rowsOf(engine, elements, checks);

  const named = new Set(
    strings.flatMap(({ values }) => (values.device === undefined ? [] : [values.device])),
  );

  const devices = devicesOf(engine, inverters, [...named]);
  const unwired = unwiredOf(engine, elements);

  return {
    inverters: devices.map((device) => ({
      device: device.id,
      name: device.name,
      inputs: inputsOf(strings, device, checks),
    })),
    onNoInput: strings.filter(
      ({ values }) => values.device === undefined || values.input === undefined,
    ),
    strings,
    devices,
    types: typesOf(elements),
    unwired,
    ...unstrungOf(engine, elements, unwired, checks),
    unwiredFaces: facesOf(engine, elements, unwired),
    ...circuitsOf(engine, elements, checks),
  };
}

/** The optimizers among `elements` on modules of `unwired`, in id order, and the `checks` that
 * concern them, which name no string. */
function unstrungOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  unwired: readonly Id[],
  checks: readonly Check[],
): Pick<Wiring, "unstrungOptimizers" | "unstrungOptimizerChecks"> {
  const unstrung = readKinds(engine, elements, ["optimizer"]).flatMap(([id, { modules }]) =>
    modules.some((module) => unwired.includes(module)) ? [id] : [],
  );

  const lines = distinct(checks.filter((check) => unstrung.includes(check.ids[0] ?? -1)));

  return {
    unstrungOptimizers: unstrung,
    ...(lines.length > 0 && { unstrungOptimizerChecks: lines }),
  };
}

/** The place of `element` among its building's elements of its kind, from 1. */
function numberOf(elements: readonly Element[], element: Id): number {
  const one = elements.find(({ id }) => id === element);

  const like = elements.filter(
    ({ kind, building }) => kind === one?.kind && building === one.building,
  );

  return like.findIndex(({ id }) => id === element) + 1;
}

/** A roof face with its number among its building's faces, or a balcony with `side` of its
 * railing, and how many of some modules it holds. */
export interface FaceCount {
  readonly face: Id;
  readonly side?: RailingSide;
  readonly number: number;
  readonly modules: number;
}

/** The roof faces and railing sides the fields of `modules` lie on, each with how many of them. */
export function facesOf(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  modules: readonly Id[],
): readonly FaceCount[] {
  const fields = elements.flatMap(({ id, field }) =>
    field !== undefined && modules.includes(id) ? [field] : [],
  );

  const reading = fields.length === 0 ? undefined : engine.read([...new Set(fields)]);

  if (reading === undefined || "refused" in reading) return [];

  const counts = new Map<string, FaceCount>();

  for (const field of fields) {
    const value = reading.derived.get(field);

    if (value?.kind !== "moduleField") continue;

    const { carrier } = value;
    const face = carrier.kind === "roofFace" ? carrier.face : carrier.balcony;
    const side = carrier.kind === "roofFace" ? undefined : carrier.side;
    const key = `${face}${side ?? ""}`;
    const count = counts.get(key);

    counts.set(key, {
      face,
      ...(side !== undefined && { side }),
      number: numberOf(elements, face),
      modules: (count?.modules ?? 0) + 1,
    });
  }

  return [...counts.values()].toSorted((a, b) => a.face - b.face);
}

/** The document's module types among `elements`, by name. */
export const typesOf = (elements: readonly Element[]): readonly TypeName[] =>
  elements.flatMap(({ id, kind, name }) =>
    kind === "moduleType" ? [{ id, name: name ?? "" }] : [],
  );
