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

/** A typed number: a decimal comma as a point; none where it is no number. */
export function typedNumber(text: string): number | undefined {
  const value = Number(text.trim().replace(",", "."));

  return text.trim() === "" || !Number.isFinite(value) ? undefined : value;
}

/** Energy in Wh as kWh in the language spoken: whole above 100 kWh, else to a tenth. */
export function energyText(wh: number): string {
  const kwh = wh / 1000;

  return `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: Math.abs(kwh) >= 100 ? 0 : 1 }).format(kwh)} kWh`;
}

/** A share, 0 to 1, as a percentage to a tenth in the language spoken. */
export const shareText = (share: number): string =>
  new Intl.NumberFormat(getLocale(), { style: "percent", maximumFractionDigits: 1 }).format(share);
