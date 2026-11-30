// The Strings level's lines for the limits a plant is over (ADR 34, #961, #970): each check of
// the engine in German and English, naming its figure and its limit.
import type { Check, CheckCode } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";
import { shownNumber } from "./numbers.ts";

/** What a line names besides the check's own figure and limit. */
export interface Named {
  /** The module counts of the strings in parallel, as they read. */
  readonly counts: string;
  /** How many inputs the string's inverter has. */
  readonly inputs: number;
}

type Words = (inputs: {
  readonly figure: string;
  readonly limit: string;
  readonly counts: string;
  readonly inputs: number;
  readonly input: number;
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
} satisfies Record<CheckCode, Words>;

/** The line for `check`, in the app's language. */
export const checkWords = (check: Check, { counts, inputs }: Named): string =>
  WORDS[check.code]({
    figure: shownNumber(check.figure ?? 0, 1),
    limit: shownNumber(check.limit ?? 0, 1),
    counts,
    inputs,
    input: check.input ?? 0,
  });
