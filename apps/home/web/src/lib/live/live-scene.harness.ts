// What the live scene's component tests share: a layout whose stored document holds a house.
import type { SceneLayout } from "./dashboard.ts";
import { DATASHEET } from "../editor/modules.harness.ts";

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
