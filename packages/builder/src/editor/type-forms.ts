// Datasheet forms use the same fields and parser for all types (ADR 34).
import type { Datasheet, MicroInverterType, OptimizerType } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";

/** One field of a form: free text, a number in its unit, or one of its choices. */
export type FormField = { readonly key: string; readonly label: () => string } & (
  | { readonly kind: "text" }
  /** `whole`: only a whole number is one. */
  | { readonly kind: "number"; readonly unit: string; readonly whole?: boolean }
  | {
      readonly kind: "choice";
      readonly choices: readonly { readonly value: string; readonly label: () => string }[];
    }
);

/** What a form's values make: its type, or the keys of the fields that keep it from one. */
export type Made<Type> = { readonly type: Type } | { readonly missing: readonly string[] };

export interface TypeForm<Type> {
  readonly fields: readonly FormField[];
  readonly made: (values: Readonly<Record<string, string>>) => Made<Type>;
}

/** A value read from what a field holds: text trimmed, a number with a point or a comma. */
type Read = string | number;

/** `typed` as `field` reads it; none where it is blank, no number or none of its choices. */
function readOf(field: FormField, typed = ""): Read | undefined {
  const text = typed.trim();

  if (text === "") return undefined;

  if (field.kind === "text") return text;

  if (field.kind === "choice")
    return field.choices.some(({ value }) => value === text) ? text : undefined;

  // A number in full, so "9OO" is none, not 9.
  const number = /^-?\d+(?:[.,]\d+)?$/u.test(text) ? Number(text.replace(",", ".")) : Number.NaN;

  if (!Number.isFinite(number) || (field.whole === true && !Number.isInteger(number)))
    return undefined;

  return number;
}

/** The values of `fields` read from `values`, or the keys of those that hold none. */
function readAll(
  fields: readonly FormField[],
  values: Readonly<Record<string, string>>,
): { readonly read: ReadonlyMap<string, Read> } | { readonly missing: readonly string[] } {
  const read = new Map<string, Read>();
  const missing: string[] = [];

  for (const field of fields) {
    const value = readOf(field, values[field.key]);

    if (value === undefined) missing.push(field.key);
    else read.set(field.key, value);
  }

  return missing.length > 0 ? { missing } : { read };
}

const number = (key: string, label: () => string, unit: string, whole = false): FormField => ({
  key,
  label,
  kind: "number",
  unit,
  ...(whole && { whole }),
});

const MAKER: FormField = { key: "maker", label: m.editor_type_maker, kind: "text" };

const MODEL: FormField = { key: "model", label: m.editor_type_model, kind: "text" };

const MODULE_FIELDS: readonly FormField[] = [
  { key: "name", label: m.editor_type_model, kind: "text" },
  number("pmax", m.editor_module_pmax, "W"),
  number("vmp", m.editor_module_vmp, "V"),
  number("imp", m.editor_module_imp, "A"),
  number("voc", m.editor_module_voc, "V"),
  number("isc", m.editor_module_isc, "A"),
  number("powerCoefficient", m.editor_module_power_coefficient, "%/K"),
  number("voltageCoefficient", m.editor_module_voltage_coefficient, "%/K"),
  number("currentCoefficient", m.editor_module_current_coefficient, "%/K"),
  number("width", m.editor_field_width, "mm"),
  number("height", m.editor_module_height, "mm"),
  number("bypassDiodes", m.editor_module_bypass_diodes, "", true),
];

export const MODULE_FORM: TypeForm<Datasheet> = {
  fields: MODULE_FIELDS,
  made: (values) => {
    const all = readAll(MODULE_FIELDS, values);

    if ("missing" in all) return all;

    const value = (key: string): number => Number(all.read.get(key));

    return {
      type: {
        name: String(all.read.get("name")),
        pmax: value("pmax"),
        vmp: value("vmp"),
        imp: value("imp"),
        voc: value("voc"),
        isc: value("isc"),
        powerCoefficient: value("powerCoefficient"),
        voltageCoefficient: value("voltageCoefficient"),
        currentCoefficient: value("currentCoefficient"),
        width: value("width") / 1000,
        height: value("height") / 1000,
        bypassDiodes: value("bypassDiodes"),
      },
    };
  },
};

const MODULES_SERVED: FormField = {
  key: "modulesServed",
  label: m.editor_type_modules_served,
  kind: "choice",
  choices: ["1", "2", "4"].map((value) => ({ value, label: () => value })),
};

/** Whether a device's modules run in series into one tracker, or each has its own. */
const tracking = (key: string): FormField => ({
  key,
  label: m.editor_tracking,
  kind: "choice",
  choices: [
    { value: "series", label: m.editor_tracking_series },
    { value: "tracked", label: m.editor_tracking_tracked },
  ],
});

const FIELDS: readonly FormField[] = [
  MAKER,
  MODEL,
  MODULES_SERVED,
  number("maxInputVoltage", m.editor_type_max_input_voltage, "V"),
  number("maxInputCurrent", m.editor_type_max_input_current, "A"),
  number("maxInputPower", m.editor_type_max_input_power, "W"),
  number("maxOutputVoltage", m.editor_type_max_output_voltage, "V"),
  number("maxOutputCurrent", m.editor_type_max_output_current, "A"),
  {
    key: "conversion",
    label: m.editor_optimizer_conversion,
    kind: "choice",
    choices: [
      { value: "buck", label: m.editor_optimizer_buck },
      { value: "buckAndBoost", label: m.editor_optimizer_buck_and_boost },
    ],
  },
  tracking("inputs"),
  number("efficiency", m.editor_type_efficiency, "%"),
];

const isServed = (served: number): served is OptimizerType["modulesServed"] =>
  served === 1 || served === 2 || served === 4;

/** An optimizer's datasheet: whether it would print is the engine's to say (`invalid_number`). */
export const OPTIMIZER_FORM: TypeForm<OptimizerType> = {
  fields: FIELDS,
  made: (values) => {
    const all = readAll(FIELDS, values);

    if ("missing" in all) return all;

    const text = (key: string): string => String(all.read.get(key));
    const value = (key: string): number => Number(all.read.get(key));
    const served = value("modulesServed");
    const conversion = text("conversion") === "buck" ? "buck" : "buckAndBoost";

    return isServed(served)
      ? {
          type: {
            maker: text("maker"),
            model: text("model"),
            modulesServed: served,
            maxInputVoltage: value("maxInputVoltage"),
            maxInputCurrent: value("maxInputCurrent"),
            maxInputPower: value("maxInputPower"),
            maxOutputVoltage: value("maxOutputVoltage"),
            maxOutputCurrent: value("maxOutputCurrent"),
            conversion,
            inputs: text("inputs") === "series" ? "series" : "tracked",
            efficiency: value("efficiency"),
          },
        }
      : { missing: ["modulesServed"] };
  },
};

const MICRO_FIELDS: readonly FormField[] = [
  MAKER,
  MODEL,
  MODULES_SERVED,
  number("mpptMinVoltage", m.editor_micro_inverter_mppt_min_voltage, "V"),
  number("mpptMaxVoltage", m.editor_micro_inverter_mppt_max_voltage, "V"),
  number("startVoltage", m.editor_micro_inverter_start_voltage, "V"),
  number("maxVoltage", m.editor_micro_inverter_max_voltage, "V"),
  number("maxCurrent", m.editor_micro_inverter_max_current, "A"),
  tracking("tracking"),
  number("acRating", m.editor_micro_inverter_ac_rating, "W"),
  number("efficiency", m.editor_type_efficiency, "%"),
  number("maxOnCircuit", m.editor_micro_inverter_max_on_circuit, "", true),
];

/** A micro-inverter's datasheet: its input block is typed once and stands for each of its inputs,
 * as a datasheet prints it, or in series for the one input they make. Whether it would print is
 * the engine's to say (`invalid_number`). */
export const MICRO_INVERTER_FORM: TypeForm<MicroInverterType> = {
  fields: MICRO_FIELDS,
  made: (values) => {
    const all = readAll(MICRO_FIELDS, values);

    if ("missing" in all) return all;

    const text = (key: string): string => String(all.read.get(key));
    const value = (key: string): number => Number(all.read.get(key));
    const served = value("modulesServed");

    if (!isServed(served)) return { missing: ["modulesServed"] };

    const input = {
      mpptMinVoltage: value("mpptMinVoltage"),
      mpptMaxVoltage: value("mpptMaxVoltage"),
      startVoltage: value("startVoltage"),
      maxVoltage: value("maxVoltage"),
      maxCurrent: value("maxCurrent"),
    };

    return {
      type: {
        maker: text("maker"),
        model: text("model"),
        modulesServed: served,
        inputs: Array.from({ length: served }, () => ({ ...input })),
        tracking: text("tracking") === "series" ? "series" : "tracked",
        acRating: value("acRating"),
        efficiency: value("efficiency"),
        maxOnCircuit: value("maxOnCircuit"),
      },
    };
  },
};
