// The Strings level's lines for the limits a plant is over (ADR 34, #961, #970, #973): each check
// of the engine in German and English, naming its figure and its limit.
import type { Check, CheckCode } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import type { CircuitRow } from "./circuits.ts";
import { shownNumber } from "./numbers.ts";

/** What a line names besides the check's own figure and limit. */
export interface Named {
  /** The module counts of the strings in parallel, as they read. */
  readonly counts: string;
  /** How many inputs the string's inverter has. */
  readonly inputs: number;
  /** The micro-inverters a micro-inverter's line covers, as `microInvertersOf` words them. */
  readonly who?: string;
}

type Words = (inputs: {
  readonly figure: string;
  readonly limit: string;
  readonly counts: string;
  readonly inputs: number;
  readonly input: number;
  readonly who: string;
}) => string;

const WORDS = {
  over_maximum_voltage: m.editor_check_over_maximum_voltage,
  under_start_voltage: m.editor_check_under_start_voltage,
  under_window: m.editor_check_under_window,
  over_window: m.editor_check_over_window,
  over_maximum_current: m.editor_check_over_maximum_current,
  unequal_strings: m.editor_check_unequal_strings,
  lacking_input: m.editor_check_lacking_input,
  on_no_input: m.editor_check_on_no_input,
  optimizer_over_input_voltage: m.editor_check_optimizer_over_input_voltage,
  optimizer_over_input_current: m.editor_check_optimizer_over_input_current,
  optimizer_over_input_power: m.editor_check_optimizer_over_input_power,
  micro_inverter_over_input_voltage: m.editor_check_micro_inverter_over_input_voltage,
  micro_inverter_over_input_current: m.editor_check_micro_inverter_over_input_current,
  micro_inverter_under_start_voltage: m.editor_check_micro_inverter_under_start_voltage,
  micro_inverter_under_window: m.editor_check_micro_inverter_under_window,
  micro_inverter_over_window: m.editor_check_micro_inverter_over_window,
  micro_inverter_on_no_circuit: m.editor_check_micro_inverter_on_no_circuit,
  over_circuit_count: m.editor_check_over_circuit_count,
} satisfies Record<CheckCode, Words>;

/** Whether `check` concerns one micro-inverter, which its ids name last. */
export const isMicroInverters = ({ code }: Check): boolean => code.startsWith("micro_inverter_");

/** Whether `a` and `b` read as the same line: one limit by one figure, and for micro-inverters
 * the same circuit or none. */
const alike = (a: Check, b: Check): boolean =>
  a.code === b.code &&
  a.figure === b.figure &&
  a.limit === b.limit &&
  (!isMicroInverters(a) || a.ids.slice(0, -1).join() === b.ids.slice(0, -1).join());

/** `checks` with each limit once: devices alike over the same limit by the same figure would read
 * as the same line. Micro-inverters' make one line that names each of them, in the order of the
 * checks. */
export const distinct = (checks: readonly Check[]): readonly Check[] =>
  checks.flatMap((check, at) => {
    const first = checks.findIndex((other) => alike(other, check));

    if (first !== at) return [];

    if (!isMicroInverters(check)) return [check];

    const covered = checks.flatMap((other) => (alike(other, check) ? other.ids.slice(-1) : []));

    return [{ ...check, ids: [...check.ids.slice(0, -1), ...covered] }];
  });

/** The micro-inverters a micro-inverter's line covers: how many, and on a circuit of `circuits`
 * their numbers as the circuit orders them. */
export function microInvertersOf({ ids }: Check, circuits: readonly CircuitRow[]): string {
  const circuit = circuits.find(({ id }) => id === ids[0]);

  if (circuit === undefined) return m.editor_check_micro_inverters_counted({ count: ids.length });

  const numbers = ids
    .slice(1)
    .map((id) => circuit.values.microInverters.indexOf(id) + 1)
    .toSorted((a, b) => a - b);

  return m.editor_check_micro_inverters_numbered({
    count: numbers.length,
    numbers: numbers.join(", "),
  });
}

/** Checks whose figure and limit are counts, worded whole. */
const COUNTED: ReadonlySet<CheckCode> = new Set(["over_circuit_count"]);

/** The line for `check`, in the app's language. */
export function checkWords(check: Check, { counts, inputs, who = "" }: Named): string {
  const digits = COUNTED.has(check.code) ? 0 : 1;

  return WORDS[check.code]({
    figure: shownNumber(check.figure ?? 0, digits),
    limit: shownNumber(check.limit ?? 0, digits),
    counts,
    inputs,
    input: check.input ?? 0,
    who,
  });
}
