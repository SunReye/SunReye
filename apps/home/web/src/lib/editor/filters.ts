// Home's filters (ADR 31 *Filters*): the builder's levels choose one (#928); Dach opens.
import type { Filter, Levels } from "@sunreye/builder/editor";

export const HOME_FILTERS = [
  {
    name: "dach",
    pickable: [
      "building",
      "part",
      "face",
      "edge",
      "point",
      "opening",
      "balcony",
      "obstacle",
      "groundSurface",
      "fence",
      "carPlace",
      "groundRackField",
      "neighbour",
    ],
    modes: [
      "select",
      "move",
      "rotate",
      "resize",
      "editShape",
      "line",
      "rectangle",
      "roofFromLines",
      "fence",
    ],
  },
  {
    name: "module",
    pickable: ["face", "module", "moduleField", "roofItem", "existingPv"],
    modes: ["select", "move", "rotate", "resize", "layRow"],
  },
  {
    name: "verdrahtung",
    pickable: ["module", "optimizer", "microInverter", "string", "acCircuit"],
    modes: ["select", "wire"],
  },
  {
    name: "equipment",
    pickable: ["inverter", "battery", "meter", "wallbox", "grid"],
    modes: ["select", "move", "rotate"],
  },
] as const satisfies readonly [Filter, ...Filter[]];

/** The filter each of the builder's levels puts in force (ADR 31): Dach at the root. */
export const HOME_LEVELS: Levels = {
  buildings: "dach",
  surroundings: "dach",
  equipment: "equipment",
  modules: "module",
  strings: "verdrahtung",
};
