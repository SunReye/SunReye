// What a label says after its object's name (#908 *Labels*, #961): its numbers, short, in the
// language spoken now. A module says its string and its place in the wiring order, a string its
// module count and cold open-circuit voltage.
import { m } from "../paraglide/messages.js";
import type { Said } from "./labels.ts";
import { shownNumber } from "./numbers.ts";

/** The numbers `says` shows after its name. */
export function labelNumbers({ values, wired }: Said): readonly string[] {
  if (values?.kind === "part")
    return [
      `${m.editor_label_eave()} ${shownNumber(values.eaveHeight, 2)} m`,
      `${m.editor_label_ridge()} ${shownNumber(values.ridgeHeight, 2)} m`,
    ];

  if (values?.kind === "face")
    return [`${shownNumber(values.pitch, 1)}°`, `${shownNumber(values.area, 1)} m²`];

  if (values?.kind === "edge") return [`${shownNumber(values.length, 2)} m`];

  if (values?.kind === "module")
    return wired === undefined
      ? [m.editor_label_no_string()]
      : [wired.name, m.editor_label_place({ place: wired.place, of: wired.of })];

  if (values?.kind === "string")
    return [
      m.editor_string_modules({ count: values.modules.length }),
      ...(values.coldVoltage === undefined
        ? []
        : [m.editor_label_cold({ volts: shownNumber(values.coldVoltage, 0) })]),
    ];

  return [];
}
