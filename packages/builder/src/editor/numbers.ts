// Numbers as the editor's fields show them and take them back (ADR 21): the language's decimal
// separator, a comma in German, and no grouping, since a typed value reads one comma as its point.
import { getLocale } from "../paraglide/runtime.js";

/** `value` with `digits` decimals in the language spoken now. */
export const shownNumber = (value: number, digits: number): string =>
  new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(value);
