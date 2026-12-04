// What the live scene's component tests share: a layout whose stored document holds a house.
import { openEngine, type Engine, type Operation } from "@sunreye/scene";
import type { SceneLayout } from "./dashboard.ts";
import { saved } from "../editor/document.harness.ts";
import { DATASHEET, ROOF, row, TYPED } from "../editor/modules.harness.ts";

/** A 10 m × 8 m gabled house round the origin, as the engine saves it. */
export const HOUSE =
  '{"version":1,"nextId":13,"scene":{"buildings":[{"id":1,"points":[{"id":3,"x":-5.0,"z":-4.0},{"id":4,"x":-5.0,"z":4.0},{"id":5,"x":5.0,"z":4.0},{"id":6,"x":5.0,"z":-4.0}],"edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":5},{"id":9,"from":5,"to":6},{"id":10,"from":6,"to":3}],"parts":[{"id":2,"wallLine":[{"edge":7,"overhang":0.3},{"edge":8,"overhang":0.5},{"edge":9,"overhang":0.3},{"edge":10,"overhang":0.5}],"eaveHeight":3.0,"faces":[{"id":11,"pitch":36.86989764584402,"baseEdge":8},{"id":12,"pitch":36.86989764584402,"baseEdge":10}]}],"recipe":{"generator":"readyRoof","roof":"satteldach","corner":[-5.0,-4.0],"width":10.0,"depth":8.0,"eaveHeight":3.0,"top":6.0,"turn":0.0}}]}}';

export const layout: SceneLayout = {
  appliesFrom: "2026-11-01T00:00:00Z",
  document: HOUSE,
  strings: [
    {
      id: 11,
      name: "Süd",
      datasheet: DATASHEET,
      device: 1,
      input: 1,
      modules: 2,
      optimized: 0,
      tilt: 35,
      azimuth: 0,
      loss: 2,
    },
  ],
  warnings: [],
};

/** What `wiredHouse` made, by the ids the engine gave it. */
export interface Wired {
  readonly document: string;
  /** The string, its inverter's device and its three modules. */
  readonly string: number;
  readonly modules: readonly number[];
  /** Equipment objects by device: an inverter on the south wall, a battery and a wallbox's car
   * place on the ground. */
  readonly inverter: { readonly id: number; readonly device: number };
  readonly battery: { readonly id: number; readonly device: number };
  readonly place: { readonly id: number; readonly device: number };
}

/** The ids `engine`'s call created. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the engine, called in place.
function made(engine: Engine, step: Operation): readonly number[] {
  const answer = engine.apply(step);

  if ("refused" in answer) throw new Error(answer.refused.code);

  return answer.created;
}

/** A Satteldach with a row of three modules wired as one string on input 1 of device 1, that
 * inverter on its south wall, a battery (device 8) and a car place (device 9) on the
 * ground: as the editor saves it. */
export function wiredHouse(wasm: Parameters<typeof openEngine>[0]): Wired {
  const engine = openEngine(wasm);

  made(engine, ROOF);
  made(engine, TYPED);

  made(engine, row([2, 6.5], [4.4, 6.5]));

  const modules = engine
    .elements()
    .filter(({ kind }) => kind === "module")
    .map(({ id }) => id);

  const [string = 0] = made(engine, { op: "addString", name: "Süd" });

  made(engine, { op: "wire", ids: modules, into: string });
  made(engine, { op: "set", ids: [string], property: "device", value: 1 });
  made(engine, { op: "set", ids: [string], property: "input", value: 1 });

  const [inverter = 0] = made(engine, {
    op: "add",
    object: { kind: "equipment", equipment: "inverter", device: 1 },
    place: { part: 2, edge: 8, offset: 2 },
  });

  const [battery = 0] = made(engine, {
    op: "add",
    object: { kind: "equipment", equipment: "battery", device: 8 },
    place: { ground: [-3, 10] },
  });

  const [place = 0] = made(engine, {
    op: "add",
    object: { kind: "carPlace", device: 9 },
    place: { ground: [-8, 8] },
  });

  return {
    document: saved(engine),
    string,
    modules,
    inverter: { id: inverter, device: 1 },
    battery: { id: battery, device: 8 },
    place: { id: place, device: 9 },
  };
}

/** `wiredHouse` plus a 15 m tree behind it and an unequipped bungalow to the east. */
export function surroundedHouse(
  wasm: Parameters<typeof openEngine>[0],
  tree: readonly [number, number] = [0, -20],
): string {
  const wired = wiredHouse(wasm);
  const engine = openEngine(wasm);

  engine.load(wired.document);
  made(engine, {
    op: "add",
    object: {
      kind: "obstacle",
      obstacle: { kind: "tree", crown: "broadleaf", height: 15, radius: 3 },
    },
    place: { ground: tree },
  });
  made(engine, { op: "placeTemplate", template: "bungalow", corner: [25, 15] });

  return saved(engine);
}
