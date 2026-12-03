// Each MPPT input's learned correction beside its strings (ADR 17, ADR 35 *The Strings group*,
// #1003): read as the core stores it, the factor at the plant-local month and hour.
import type { InputRow, InverterRow } from "./strings.ts";
import { wallOf } from "./zoned.ts";

/** In kWh, the last 30 days measured against the uncorrected model, as the core stored them. */
export interface Recent {
  readonly measured: number;
  readonly modelled: number;
}

/** One MPPT input's correction as `GET /api/v1/corrections` serves it. */
export interface StoredCorrection {
  readonly device: number;
  readonly input: number;
  /** Plant-local month 1–12 and hour 0–23; an unlearned cell applies 1. */
  readonly factors: readonly {
    readonly month: number;
    readonly hour: number;
    readonly factor: number;
  }[];
  readonly recent?: Recent | null;
}

/** An input's correction now, and its last 30 days where stored. */
export interface Correction {
  readonly factor: number;
  readonly recent?: Recent;
}

/** A plant-local month 1–12 and hour 0–23. */
export interface Cell {
  readonly month: number;
  readonly hour: number;
}

/** The plant-local month and hour at `at` in `zone`. */
export function cellOf(zone: string, at: number): Cell {
  const { day, minutes } = wallOf(zone, at);

  return { month: Number(day.slice(5, 7)), hour: Math.floor(minutes / 60) };
}

function correctionOf({ factors, recent }: StoredCorrection, { month, hour }: Cell): Correction {
  const cell = factors.find((each) => each.month === month && each.hour === hour);

  return { factor: cell?.factor ?? 1, ...(recent !== null && recent !== undefined && { recent }) };
}

/** `inverters` with each input the host stores a correction for carrying it at `cell`. */
export function corrected(
  inverters: readonly InverterRow[],
  stored: readonly StoredCorrection[],
  cell: Cell,
): readonly InverterRow[] {
  if (stored.length === 0) return inverters;

  const inputOf = (device: number, row: InputRow): InputRow => {
    const found = stored.find((each) => each.device === device && each.input === row.input);

    return found === undefined ? row : { ...row, correction: correctionOf(found, cell) };
  };

  return inverters.map((inverter) => ({
    ...inverter,
    inputs: inverter.inputs.map((row) => inputOf(inverter.device, row)),
  }));
}

/** One MPPT input's learned correction now, as the Ertrag level lists it. */
export interface Learned {
  readonly device: number;
  readonly input: number;
  readonly factor: number;
}

/** Each stored correction at `cell`: an unlearned cell applies 1. */
export const learnedOf = (stored: readonly StoredCorrection[], cell: Cell): readonly Learned[] =>
  stored.map(({ device, input, factors }) => ({
    device,
    input,
    factor:
      factors.find((each) => each.month === cell.month && each.hour === cell.hour)?.factor ?? 1,
  }));

/** What shows of them: a factor that rounds to 1 at two decimals is no correction. */
export const changed = (learned: readonly Learned[]): readonly Learned[] =>
  learned.filter(({ factor }) => Math.round(factor * 100) !== 100);
