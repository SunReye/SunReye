// The core's module types as the editor's library (ADR 17, 34, #957): the document carries a
// type by value, its datasheet and nothing of the core's, as the engine reads no other field.
import type { Datasheet } from "@sunreye/scene";
import type { ModuleType } from "../api/layouts.ts";

export const datasheetOf = (type: Readonly<ModuleType>): Datasheet => ({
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
