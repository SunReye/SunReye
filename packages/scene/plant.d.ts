// The plant's electrical results (ADR 34): what `Engine.results` asks and answers.

/** Where the plant stands and when, in seconds since 1970, UTC. */
export interface Moment {
  readonly latitude: number;
  readonly longitude: number;
  readonly unix: number;
}

/** Where the plant stands and the weather at one instant, as `pv` reads them: irradiance in W/m²,
 * temperature in °C, wind in m/s where the source has it. */
export interface WeatherInstant extends Moment {
  readonly ghi: number;
  readonly dni: number;
  readonly dhi: number;
  readonly temperature: number;
  readonly wind?: number;
  /** The far horizon, where one is supplied. */
  readonly horizon?: HorizonProfile;
}

/** The time slider's clear sky in place of weather (ADR 35, #1003): Ineichen and Perez's at sea
 * level, Linke turbidity 3, still air at 20 °C, capping no MPPT input of an inverter. */
export interface ClearInstant extends Moment {
  readonly clear: true;
  readonly horizon?: HorizonProfile;
}

export type Instant = WeatherInstant | ClearInstant;

/** Where the sun stands, in degrees: from the zenith, and its azimuth from south, west positive,
 * as `pv` reckons it for the shading table. */
export interface Sun {
  readonly zenith: number;
  readonly azimuth: number;
}

/** An MPPT input's operating point: its inverter's device and its number from 1. */
export interface InputPower {
  readonly device: number;
  readonly input: number;
  /** Amperes, volts and watts. */
  readonly current: number;
  readonly voltage: number;
  readonly power: number;
}

/** An inverter's watts: its inputs summed, and past its efficiency curve and AC rating where it
 * has an inverter type, absent where it has none. */
export interface InverterPower {
  readonly device: number;
  readonly dc: number;
  readonly ac?: number;
}

/** A micro-inverter's watts: its inputs summed, and past its efficiency curve and AC rating. */
export interface MicroPower {
  readonly id: number;
  readonly dc: number;
  readonly ac: number;
}

/** A plant's results at one instant (ADR 37), under the scene's ids: its strings, micro-inverters
 * and AC circuits in the scene's order, inputs and inverters by device. What carries no power, a
 * string on no input or a micro-inverter on no circuit, answers 0. */
export interface Powered {
  readonly strings: readonly { readonly id: number; readonly power: number }[];
  readonly inputs: readonly InputPower[];
  readonly inverters: readonly InverterPower[];
  readonly microInverters: readonly MicroPower[];
  /** Each AC circuit's AC watts. */
  readonly acCircuits: readonly { readonly id: number; readonly power: number }[];
}

/** The far horizon (ADR 17): `[azimuth, elevation]` pairs in degrees, one per degree from −180
 * going east, azimuth 0 south, each elevation 0 to 90. */
export type HorizonProfile = readonly (readonly [number, number])[];

/** Weather at a fixed step, as columns: sample `i` is stamped `start + i × step` seconds since
 * 1970, UTC; irradiance in W/m², temperature in °C, wind in m/s, null where unknown. */
export interface Steps {
  readonly start: number;
  readonly step: number;
  readonly ghi: readonly number[];
  readonly dni: readonly number[];
  readonly dhi: readonly number[];
  readonly temperature: readonly number[];
  readonly wind?: readonly (number | null)[];
}

/** A copper cable: metres one way and mm² per conductor. */
export interface Copper {
  readonly length: number;
  readonly crossSection: number;
}

/** The shading table and each unit's year an engine keeps (ADR 37, #999), as the browser stores
 * them between sessions; only an engine of the same build reads them. */
export interface Kept {
  readonly table: Uint8Array;
  readonly years: Uint8Array;
}

/** A share of a scene's shading table (ADR 37, #1009), as an engine traced it. */
export interface TablePart {
  /** The share's bytes: every share of one count, joined, is a `Kept` table. */
  readonly table: Uint8Array;
  /** Whether what shading reads of the scene changed since the table the engine kept. */
  readonly traced: boolean;
  /** How many cells, a module at a sky node, the share traced. */
  readonly cells: number;
}

/** A year's run over some of its UTC months (ADR 37, #999), as an engine wrote it: text handed to
 * `mergeYears` unread, since a parse would lose a negative zero's sign. */
export interface YearPart {
  /** The UTC months it ran, 0 for January. */
  readonly months: readonly number[];
  readonly text: string;
}

/** A year's run (ADR 37): where the plant stands, the weather, and what ADR 17 says a run is
 * given, never stored in the scene. */
export interface YearRun {
  readonly latitude: number;
  readonly longitude: number;
  readonly weather: Steps;
  readonly horizon?: HorizonProfile;
  /** Of the light reaching the cells, in %. */
  readonly soiling?: number;
  /** Each string's cable by the string's id, each inverter's by its device. */
  readonly cables?: {
    readonly dc?: Readonly<Record<string, Copper>>;
    readonly ac?: Readonly<Record<string, Copper & { readonly threePhase: boolean }>>;
  };
  /** A linear performance warranty in %, and how many years' yield to give. */
  readonly warranty?: {
    readonly firstYear: number;
    readonly yearly: number;
    readonly years: number;
  };
}

/** Wh by UTC month, January first, and their sum. */
export interface Months {
  readonly months: readonly number[];
  readonly total: number;
}

/** What an AC side delivers, and what its rating cut off it. */
export interface AcYear {
  readonly energy: Months;
  readonly clipped: Months;
}

/** A loss chain (ADR 17): the light on the planes, then each loss by its stable id. A loss the
 * run did not compute is absent; one may be negative. */
export interface Chain {
  readonly planes: Months;
  readonly steps: readonly {
    readonly id: string;
    readonly en: string;
    readonly de: string;
    readonly after: Months;
    readonly lost: Months;
  }[];
}

/** A loss's stable id (ADR 17), in the order a chain applies it. */
export type LossId =
  | "horizon"
  | "beam_shading"
  | "diffuse_shading"
  | "incidence"
  | "soiling"
  | "irradiance_level"
  | "temperature"
  | "string"
  | "mismatch"
  | "mppt_limits"
  | "dc_cable"
  | "inverter"
  | "clipping"
  | "ac_cable";

/** A module's year (ADR 37), without months: what it delivers in Wh past its inverter's chain,
 * and each loss that chain has, in Wh, the losses up to `temperature` its own, mismatch its peak
 * less what it delivers free of limits, the rest its share. Its losses and energy add up to its
 * light on its plane; the modules' to their chains', loss by loss. An unwired module, or one on
 * what carries no power, delivers 0 and has no loss. */
export interface ModuleYear {
  readonly id: number;
  readonly energy: number;
  readonly losses: Readonly<Partial<Record<LossId, number>>>;
}

/** A year's results under the scene's ids (ADR 37). What carries no power answers nothing. */
export interface YearResults {
  readonly strings: readonly { readonly id: number; readonly energy: Months }[];
  readonly inputs: readonly {
    readonly device: number;
    readonly input: number;
    readonly energy: Months;
  }[];
  readonly inverters: readonly {
    readonly device: number;
    readonly dc: Months;
    /** Absent without an inverter type. */
    readonly ac?: AcYear;
    readonly chain: Chain;
  }[];
  readonly microInverters: readonly {
    readonly id: number;
    readonly dc: Months;
    readonly ac: AcYear;
    /** Null for one on no circuit. */
    readonly chain: Chain | null;
  }[];
  readonly acCircuits: readonly { readonly id: number; readonly energy: Months }[];
  /** The plant's: its inverters' and micro-inverters' added, over the losses all of them have. */
  readonly chain: Chain;
  /** Every module the scene places, in its order. */
  readonly modules: readonly ModuleYear[];
  /** Each year's yield in Wh by the warranty, where the run is given one. */
  readonly years?: readonly number[];
  /** Whether the run traced the shading table again. */
  readonly traced: boolean;
}

/** What the irradiance maps are run under (ADR 37): where the plant stands, the weather and the
 * far horizon, as a year's run is given them. */
export interface MapRun {
  readonly latitude: number;
  readonly longitude: number;
  readonly weather: Steps;
  readonly horizon?: HorizonProfile;
}

/** A roof face's irradiance map (ADR 37), keyed by the face's id: a grid `columns` along its eave
 * by `rows` up its slope, each sample `spacing` metres square. Sample (column, row) spans
 * `column` to `column + 1` samples along `across` from `origin` and `row` to `row + 1` along
 * `up`, both one long in the scene's frame; its value is at `row × columns + column`. */
export interface FaceMap {
  readonly id: number;
  /** A corner of the grid, on the face's plane. */
  readonly origin: readonly [number, number, number];
  readonly across: readonly [number, number, number];
  readonly up: readonly [number, number, number];
  readonly spacing: number;
  readonly columns: number;
  readonly rows: number;
  /** kWh/m² a year, NaN where a sample lies off the face. */
  readonly values: Float32Array;
}

/** Every roof face's map, the scene's buildings, parts and faces in order. */
export interface Maps {
  readonly faces: readonly FaceMap[];
}

/** What the scene closes of the sky seen from a module or a roof face's centre (ADR 37, #1002),
 * keyed by its id, on the shading table's grid: `columns` azimuths from north (−180°) round through
 * east in 2° steps by `rows` elevations from the horizon to the zenith, node (column, row) at
 * `row × columns + column`. A node is 0 where the sun there is free, up to 100 for the share of a
 * module the scene shades (a face's centre is 0 or 100), and 255 where the sun stands behind the
 * place's plane. */
export interface Silhouette {
  readonly id: number;
  readonly columns: number;
  readonly rows: number;
  readonly shade: Uint8Array;
}

/** A building around the plant (ADR 33), handed to the engine and never saved: its faces, each a
 * flat polygon in the scene's frame. A hidden one still shades; a deleted one does not. */
export interface Neighbour {
  readonly id: string;
  readonly faces: readonly (readonly (readonly [number, number, number])[])[];
  readonly shown: "shown" | "hidden" | "deleted";
}
