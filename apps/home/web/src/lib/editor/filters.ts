// Home's filters (ADR 31 *Filters*): the builder's levels choose one (#928); Dach opens.
import { EQUIPMENT_KINDS, type Filter, type Levels } from "@sunreye/builder/editor";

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
      "roofWindow",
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
    pickable: ["face", "railing", "module", "moduleField", "rackField", "roofItem", "existingPv"],
    modes: ["select", "move", "rotate", "resize", "layRow"],
    map: true,
  },
  {
    name: "verdrahtung",
    pickable: ["module", "optimizer", "microInverter", "string", "acCircuit"],
    modes: ["select", "wire"],
  },
  {
    name: "equipment",
    pickable: EQUIPMENT_KINDS,
    modes: ["select", "move", "rotate"],
  },
  {
    name: "ertrag",
    pickable: ["module", "face"],
    modes: ["select"],
    edits: false,
    map: true,
    time: true,
  },
] as const satisfies readonly [Filter, ...Filter[]];

/** The filter each of the builder's levels puts in force (ADR 31): Dach at the root. */
export const HOME_LEVELS: Levels = {
  buildings: "dach",
  surroundings: "dach",
  equipment: "equipment",
  modules: "module",
  strings: "verdrahtung",
  ertrag: "ertrag",
};
