// A roof to lay modules on (ADR 34, #957): a Satteldach whose south face is 11, and one module
// type, 13, added to it.
import type { Datasheet, MicroInverterType, Operation, OptimizerType } from "@sunreye/scene";

export const DATASHEET: Datasheet = {
  name: "AIKO-A440-MAH54Db",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
};

/** A Satteldach 10 m by 8 m: building 1, part 2, its south face 11 and its north face 12. */
export const ROOF: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 7,
};

export const SOUTH = 11;

export const TYPED: Operation = { op: "addType", type: { kind: "module", ...DATASHEET } };

/** A row on the south face from `start` to `end`, x and z, portrait. */
export const row = (start: readonly [number, number], end = start): Operation => ({
  op: "layRow",
  face: SOUTH,
  start,
  end,
  orientation: "portrait",
});

/** A made-up optimizer serving `served` modules, as a catalogue's or a hand's would be. */
export const optimizer = (model: string, served: 1 | 2 | 4 = 1): OptimizerType => ({
  maker: "Maker",
  model,
  modulesServed: served,
  maxInputVoltage: 125,
  maxInputCurrent: 14.5,
  maxInputPower: 900,
  maxOutputVoltage: 80,
  maxOutputCurrent: 15,
  conversion: "buckAndBoost",
  inputs: "series",
  efficiency: 98.8,
});

/** An optimizer type added to the document. */
export const optimizerTyped = (model: string, served: 1 | 2 | 4 = 1): Operation => ({
  op: "addType",
  type: { kind: "optimizer", ...optimizer(model, served) },
});

/** A made-up micro-inverter serving `served` modules, one input each, as a catalogue's or a
 * hand's would be: the harness's module stays within its inputs' limits. */
export const microInverter = (model: string, served: 1 | 2 | 4 = 1): MicroInverterType => ({
  maker: "Maker",
  model,
  modulesServed: served,
  inputs: Array.from({ length: served }, () => ({
    mpptMinVoltage: 16,
    mpptMaxVoltage: 60,
    startVoltage: 22,
    maxVoltage: 65,
    maxCurrent: 14,
  })),
  tracking: "tracked",
  acRating: 800,
  efficiency: 96.5,
  maxOnCircuit: 5,
});

/** A micro-inverter type added to the document. */
export const microInverterTyped = (model: string, served: 1 | 2 | 4 = 1): Operation => ({
  op: "addType",
  type: { kind: "microInverter", ...microInverter(model, served) },
});
