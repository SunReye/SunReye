// The plant's electrical results (ADR 34): what `Engine.results` asks and answers.

/** Where the plant stands and the weather at one instant, as `pv` reads them: irradiance in W/m²,
 * temperature in °C, wind in m/s where the source has it. */
export interface Instant {
  readonly latitude: number;
  readonly longitude: number;
  /** Seconds since 1970, UTC. */
  readonly unix: number;
  readonly ghi: number;
  readonly dni: number;
  readonly dhi: number;
  readonly temperature: number;
  readonly wind?: number;
}

/** An MPPT input's operating point: its inverter's place in the plant's inverters and its number
 * from 1. */
export interface InputPower {
  readonly inverter: number;
  readonly input: number;
  /** Amperes, volts and watts. */
  readonly current: number;
  readonly voltage: number;
  readonly power: number;
}

/** An inverter's watts: its inputs summed, and past its efficiency curve and AC rating where it
 * has an AC side, null where it has none. */
export interface InverterPower {
  readonly dc: number;
  readonly ac: number | null;
}

/** A micro-inverter's watts: its inputs summed, and past its efficiency curve and AC rating. */
export interface MicroPower {
  readonly dc: number;
  readonly ac: number;
}

/** A plant's results at one instant. Each list is in the plant's order, which is the scene's: its
 * strings, inverters by device, micro-inverters and AC circuits in the order they were made.
 * What carries no power, a string on no input or a micro-inverter on no circuit, answers 0. */
export interface Powered {
  /** Each string's watts. */
  readonly strings: readonly number[];
  readonly inputs: readonly InputPower[];
  readonly inverters: readonly InverterPower[];
  readonly microInverters: readonly MicroPower[];
  /** Each AC circuit's AC watts. */
  readonly acCircuits: readonly number[];
}
