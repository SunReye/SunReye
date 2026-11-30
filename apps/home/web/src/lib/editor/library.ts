// The core's module types and its catalogue's as the editor's library (ADR 17, 34, #957): the
// document carries a type by value, its datasheet and nothing of the core's, as the engine reads
// no other field. Its optimizer and micro-inverter types are the catalogue's alone (#969, #971).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the API's generated types nest mutable arrays; nothing here writes them. */
import type { Datasheet, MicroInverterType, OptimizerType } from "@sunreye/scene";
import type { ModuleCatalogue, ModuleType } from "../api/layouts.ts";

export const datasheetOf = (type: Readonly<Datasheet>): Datasheet => ({
  name: type.name,
  pmax: type.pmax,
  vmp: type.vmp,
  imp: type.imp,
  voc: type.voc,
  isc: type.isc,
  powerCoefficient: type.powerCoefficient,
  voltageCoefficient: type.voltageCoefficient,
  currentCoefficient: type.currentCoefficient,
  width: type.width,
  height: type.height,
  bypassDiodes: type.bypassDiodes,
});

/** The core's module types, then each of the catalogue's sheets' modules. */
export const libraryOf = (
  types: readonly Readonly<ModuleType>[],
  { sheets }: Readonly<ModuleCatalogue>,
): Datasheet[] => [
  ...types.map((type) => datasheetOf(type)),
  ...sheets.flatMap(({ modules = [] }) => modules.map((module) => datasheetOf(module))),
];

/** Each of the catalogue's sheets' optimizer types. */
export const optimizersOf = ({ sheets }: Readonly<ModuleCatalogue>): OptimizerType[] =>
  sheets.flatMap(({ optimizers = [] }) => optimizers.map(({ optimizer }) => optimizer));

/** Each of the catalogue's sheets' micro-inverter types. */
export const microInvertersOf = ({ sheets }: Readonly<ModuleCatalogue>): MicroInverterType[] =>
  sheets.flatMap(({ microInverters = [] }) =>
    microInverters.map(({ microInverter }) => microInverter),
  );
