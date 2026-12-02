// What a label says after its object's name (#908 *Labels*, #961): its numbers, short, in the
// language spoken now. A module says its string, or its micro-inverter's AC circuit, and its place
// in the wiring order, a string its module count and cold open-circuit voltage.
import { m } from "../paraglide/messages.js";
import type { Fitted } from "./label-fitted.ts";
import type { Said } from "./labels.ts";
import { shownNumber } from "./numbers.ts";

type Values = NonNullable<Said["values"]>;

const partNumbers = (values: Extract<Values, { kind: "part" }>): readonly string[] => [
  `${m.editor_label_eave()} ${shownNumber(values.eaveHeight, 2)} m`,
  `${m.editor_label_ridge()} ${shownNumber(values.ridgeHeight, 2)} m`,
];

/** A module's string or AC circuit and its place there; a module under a micro-inverter is in no
 * string by design, so where it is on no circuit it says so (#972). */
function moduleNumbers(
  values: Extract<Values, { kind: "module" }>,
  wired: Said["wired"],
): readonly string[] {
  if (wired !== undefined)
    return [wired.name, m.editor_label_place({ place: wired.place, of: wired.of })];

  return [
    values.microInverter === undefined ? m.editor_label_no_string() : m.editor_label_no_circuit(),
  ];
}

const stringNumbers = (values: Extract<Values, { kind: "string" }>): readonly string[] => [
  m.editor_string_modules({ count: values.modules.length }),
  ...(values.coldVoltage === undefined
    ? []
    : [m.editor_label_cold({ volts: shownNumber(values.coldVoltage, 0) })]),
];

/** An optimizer's or micro-inverter's type and module count, or a circuit's micro-inverter count
 * and AC rating (#974). */
function fittedNumbers(fitted: Fitted): readonly string[] {
  if ("type" in fitted) return [fitted.type, m.editor_string_modules({ count: fitted.modules })];

  return [
    m.editor_circuit_micro_inverters({ count: fitted.micros }),
    m.editor_label_ac_rating({ watts: shownNumber(fitted.rating, 0) }),
  ];
}

/** A string's watts at the time slider's instant: a kilowatt and more to a tenth, "≈" where they are
 * an estimate (ADR 35). */
function powerText({ watts, estimated }: NonNullable<Said["power"]>): string {
  const shown =
    Math.abs(watts) >= 1000 ? `${shownNumber(watts / 1000, 1)} kW` : `${shownNumber(watts, 0)} W`;

  return estimated ? `≈ ${shown}` : shown;
}

/** A roof part's, face's or edge's numbers: the geometry. */
function geometryNumbers(values: Values | undefined): readonly string[] {
  if (values?.kind === "part") return partNumbers(values);

  if (values?.kind === "face")
    return [`${shownNumber(values.pitch, 1)}°`, `${shownNumber(values.area, 1)} m²`];

  if (values?.kind === "edge") return [`${shownNumber(values.length, 2)} m`];

  return [];
}

/** The numbers `says` shows after its name. */
export function labelNumbers({ values, wired, fitted, power }: Said): readonly string[] {
  if (power !== undefined) return [powerText(power)];

  if (fitted !== undefined) return fittedNumbers(fitted);

  if (values?.kind === "module") return moduleNumbers(values, wired);

  if (values?.kind === "string") return stringNumbers(values);

  return geometryNumbers(values);
}
