// Generated from apps/home/core/openapi.json by `bun run --cwd packages/scene types`. Do not edit.

export interface components {
    schemas: {
        /** @description One battery model's datasheet values. */
        readonly BatteryType: {
            /**
             * Format: double
             * @description Watts.
             */
            readonly chargePower: number;
            /** Format: double */
            readonly dischargePower: number;
            /** @description The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one. */
            readonly madeIn?: string | null;
            readonly maker: string;
            /** @description The country of the maker's registered seat, ISO 3166-1 alpha-2. */
            readonly makerCountry?: string | null;
            readonly model: string;
            /**
             * Format: double
             * @description In %.
             */
            readonly roundTripEfficiency: number;
            /**
             * Format: double
             * @description Watt-hours.
             */
            readonly usableCapacity: number;
        };
        /** @description A PV module model's datasheet values. */
        readonly Datasheet: {
            /** Format: int32 */
            readonly bypassDiodes: number;
            /** Format: double */
            readonly currentCoefficient: number;
            /** Format: double */
            readonly height: number;
            /** Format: double */
            readonly imp: number;
            /** Format: double */
            readonly isc: number;
            readonly name: string;
            /**
             * Format: double
             * @description Watts at standard test conditions.
             */
            readonly pmax: number;
            /**
             * Format: double
             * @description Of Pmax, Voc and Isc, in %/K.
             */
            readonly powerCoefficient: number;
            /**
             * Format: double
             * @description Volts and amperes at the maximum power point.
             */
            readonly vmp: number;
            /**
             * Format: double
             * @description Open-circuit volts and short-circuit amperes.
             */
            readonly voc: number;
            /** Format: double */
            readonly voltageCoefficient: number;
            /**
             * Format: double
             * @description Metres.
             */
            readonly width: number;
        };
        /** @description One inverter model's datasheet values. */
        readonly InverterType: {
            /**
             * Format: double
             * @description Watts of AC output at its rating.
             */
            readonly acRating: number;
            /**
             * Format: double
             * @description The European weighted efficiency, in %.
             */
            readonly efficiency: number;
            /** @description The MPPT inputs, numbered from 1 in order, as `pv.mppt.*` indices. */
            readonly inputs: readonly components["schemas"]["MpptInput"][];
            /** @description The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one. */
            readonly madeIn?: string | null;
            readonly maker: string;
            /** @description The country of the maker's registered seat, ISO 3166-1 alpha-2. */
            readonly makerCountry?: string | null;
            /**
             * Format: double
             * @description Volts.
             */
            readonly maxInputVoltage: number;
            readonly model: string;
        };
        /** @description One layout version. */
        readonly Layout: components["schemas"]["Types"] & {
            /** @description RFC 3339, UTC. */
            readonly appliesFrom: string;
            /**
             * @description The geometry engine's document (ADR 30), as the engine saves it: the editor loads it.
             *     None in a layout stored before it.
             */
            readonly document?: string | null;
            readonly strings: readonly components["schemas"]["PvString"][];
            readonly warnings: readonly components["schemas"]["Warning"][];
        };
        /**
         * @description A layout change: the document from an instant on, the one writer of the strings and the
         *     devices' types (ADR 34). A member this core does not know is refused, not dropped (ADR 25).
         */
        readonly LayoutChange: {
            /** @description RFC 3339. */
            readonly appliesFrom: string;
            /**
             * @description The geometry engine's document (ADR 30), as the engine saves it. One of a format version
             *     or with a field the engine does not know is refused.
             */
            readonly document: string;
        };
        readonly ModuleType: components["schemas"]["Datasheet"] & {
            /**
             * Format: int32
             * @description Stable; never reused.
             */
            readonly id: number;
        };
        /** @description One MPPT input's limits on a datasheet. */
        readonly MpptInput: {
            /**
             * Format: double
             * @description Amperes.
             */
            readonly maxCurrent: number;
            /** Format: double */
            readonly maxVoltage: number;
            /**
             * Format: double
             * @description The voltage window, in volts.
             */
            readonly minVoltage: number;
            /**
             * Format: double
             * @description Volts.
             */
            readonly startVoltage: number;
        };
        /** @description Modules in series on one plane; strings on one MPPT input are in parallel. */
        readonly PvString: components["schemas"]["Wiring"] & {
            /**
             * Format: int32
             * @description Stable; never reused. The `pv.string.power` index.
             */
            readonly id: number;
        };
        /**
         * @description The inverter and battery types a version's devices carry, by device id, copied by value
         *     (ADR 27). Stored as this JSON, which refuses a member this build does not know (ADR 25).
         */
        readonly Types: {
            readonly batteryTypes?: {
                readonly [key: string]: components["schemas"]["BatteryType"];
            };
            readonly inverterTypes?: {
                readonly [key: string]: components["schemas"]["InverterType"];
            };
        };
        /**
         * @description A string whose open-circuit voltage in the cold exceeds its inverter's maximum DC input
         *     voltage: saved all the same, since the plant may already exist (ADR 20).
         */
        readonly Warning: {
            /**
             * Format: double
             * @description Volts, from the inverter's profile.
             */
            readonly maxInputVoltage: number;
            /**
             * Format: double
             * @description Volts at −10 °C.
             */
            readonly openCircuitVoltage: number;
            /** Format: int32 */
            readonly string: number;
        };
        /** @description Where a string sits and what it is made of. */
        readonly Wiring: {
            /**
             * Format: double
             * @description Degrees: 0 south, −90 east, 90 west.
             */
            readonly azimuth: number;
            /** @description The string's module type, by value (ADR 34): what its forecast and checks read. */
            readonly datasheet: components["schemas"]["Datasheet"];
            /**
             * Format: int32
             * @description The inverter's device id.
             */
            readonly device: number;
            /**
             * Format: int32
             * @description The MPPT input, from 1, as the `pv.mppt.*` index.
             */
            readonly input: number;
            /**
             * Format: double
             * @description Wiring, soiling and mismatch, in %.
             */
            readonly loss: number;
            /**
             * Format: int32
             * @description The library's module type a string stored before by-value types named, while its
             *     datasheet is that one's; none for a string the document brought (ADR 34).
             */
            readonly moduleType?: number | null;
            /** Format: int32 */
            readonly modules: number;
            readonly name: string;
            /**
             * Format: int32
             * @description How many of its modules have an optimizer.
             */
            readonly optimized: number;
            /**
             * Format: double
             * @description Degrees from horizontal.
             */
            readonly tilt: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type BatteryType = components['schemas']['BatteryType'];
export type Datasheet = components['schemas']['Datasheet'];
export type InverterType = components['schemas']['InverterType'];
export type Layout = components['schemas']['Layout'];
export type LayoutChange = components['schemas']['LayoutChange'];
export type ModuleType = components['schemas']['ModuleType'];
export type MpptInput = components['schemas']['MpptInput'];
export type PvString = components['schemas']['PvString'];
export type Types = components['schemas']['Types'];
export type Warning = components['schemas']['Warning'];
export type Wiring = components['schemas']['Wiring'];
