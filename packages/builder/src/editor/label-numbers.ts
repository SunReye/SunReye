// What a label says after its object's name (#908 *Labels*, #961): its numbers, short, in the
// language spoken now. A module says its string and its place in the wiring order, a string its
// module count and cold open-circuit voltage.
import { m } from "../paraglide/messages.js";
import type { Said } from "./labels.ts";
import { shownNumber } from "./numbers.ts";

type Values = NonNullable<Said["values"]>;

const partNumbers = (values: Extract<Values, { kind: "part" }>): readonly string[] => [
  `${m.editor_label_eave()} ${shownNumber(values.eaveHeight, 2)} m`,
  `${m.editor_label_ridge()} ${shownNumber(values.ridgeHeight, 2)} m`,
];

const moduleNumbers = (wired: Said["wired"]): readonly string[] =>
  wired === undefined
    ? [m.editor_label_no_string()]
    : [wired.name, m.editor_label_place({ place: wired.place, of: wired.of })];

const stringNumbers = (values: Extract<Values, { kind: "string" }>): readonly string[] => [
  m.editor_string_modules({ count: values.modules.length }),
  ...(values.coldVoltage === undefined
    ? []
    : [m.editor_label_cold({ volts: shownNumber(values.coldVoltage, 0) })]),
];

/** A roof part's, face's or edge's numbers: the geometry. */
function geometryNumbers(values: Values | undefined): readonly string[] {
  if (values?.kind === "part") return partNumbers(values);

  if (values?.kind === "face")
    return [`${shownNumber(values.pitch, 1)}°`, `${shownNumber(values.area, 1)} m²`];

  if (values?.kind === "edge") return [`${shownNumber(values.length, 2)} m`];

  return [];
}

/** The numbers `says` shows after its name. */
export function labelNumbers({ values, wired }: Said): readonly string[] {
  if (values?.kind === "module") return moduleNumbers(wired);

  if (values?.kind === "string") return stringNumbers(values);

  return geometryNumbers(values);
}
