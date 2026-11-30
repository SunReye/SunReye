// The plant's inverters as the editor's Strings level wires strings to them (ADR 34, #959): each
// device the capabilities document gives a DC side or PV series, pending ones too once the core has
// them, with its inputs' limits where it lists them, which the editor hands the engine. And the
// plant's devices with the kinds of equipment object each is (#977).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the API's generated types nest mutable arrays; nothing here writes them. */
import type { Inverter, PlantDevice } from "@sunreye/builder/editor";
import type { Capabilities, Device } from "../api/core.ts";

export type Support = Capabilities["devices"][string];

const isInverter = (support: Support | undefined): support is Support =>
  support !== undefined &&
  ((support.maxInputVoltage ?? undefined) !== undefined ||
    support.series.some((series) => series.startsWith("pv.")));

/** The inverters among `devices`, in their order. */
export const invertersOf = (
  devices: readonly Pick<Device, "id" | "name">[],
  supports: Readonly<Record<string, Support>>,
): Inverter[] =>
  devices.flatMap(({ id, name }): Inverter[] => {
    const support = supports[String(id)];

    if (!isInverter(support)) return [];

    const { inputs } = support;
    const maxInputVoltage = support.maxInputVoltage ?? undefined;

    return [
      {
        id,
        name,
        ...(maxInputVoltage !== undefined &&
          inputs !== undefined && { limits: { maxInputVoltage, inputs } }),
      },
    ];
  });

/** Each of `devices`, in their order, with the kinds of equipment object it is. */
export const plantOf = (
  devices: readonly Pick<Device, "id" | "name">[],
  supports: Readonly<Record<string, Support>>,
): PlantDevice[] =>
  devices.map(({ id, name }) => ({
    id,
    name,
    kinds: isInverter(supports[String(id)]) ? ["inverter"] : [],
  }));
