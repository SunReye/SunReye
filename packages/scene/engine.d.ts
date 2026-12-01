// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

import type {
  BalconyValues,
  Covering,
  Finish,
  Id,
  Obstacle,
  ObstacleKind,
  OpeningKind,
  Operation,
  Standing,
  WallSpot,
} from "./operation.d.ts";
import type { Engine } from "./calls.d.ts";
import type { EquipmentValues, GroundEquipmentValues } from "./equipment.d.ts";
import type { Notice } from "./codes.d.ts";
import type { GroundValues } from "./ground.d.ts";
import type { ModuleDerived } from "./module.d.ts";
import type { Orientation, RailingSide } from "./names.d.ts";
import type { RoofItemDerived, RoofItemValues, Struck } from "./roof-item.d.ts";

import type { OpeningValues } from "./opening.d.ts";
import type { FlowLine } from "./lines.d.ts";

export type * from "./operation.d.ts";

export type * from "./calls.d.ts";

export type * from "./ground.d.ts";

export type * from "./opening.d.ts";

export type * from "./module.d.ts";

export type * from "./codes.d.ts";

export type * from "./plant.d.ts";

export type * from "./lines.d.ts";

/** Triangles: x, y, z per corner and three corners per triangle, counter-clockwise seen from
 * outside. The arrays are the host's own. */
export interface Mesh {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  /** The part's own roof or wall colour, `#rrggbb`, drawn as a flat tint; none for the clay. */
  readonly tint?: string;
  /** An item's: what its triangles are drawn as, run by run in the order of `indices`, each
   * `count` of them long. None for a roof face and a wall, which a host tells apart by how they
   * lie. */
  readonly finishes?: readonly {
    readonly finish: Finish;
    readonly count: number;
  }[];
}

/** The values the engine reads for an element: metres, square metres, degrees. A point reads
 * where it is and an edge its ends, so a host draws a drawing from its answers alone. A part's
 * heights are measured from what it stands on; a face's area is sloped, overhang included. An
 * item reads where it is now and needs a new place where its part, edge or face is gone, it
 * passes its edge's end, its part is open, or it breaks its kind's rule against lower ids. */
export type Derived =
  | {
      readonly kind: "part";
      readonly eaveHeight: number;
      readonly ridgeHeight: number;
      /** `#rrggbb`, where it has its own. */
      readonly roofColour?: string;
      readonly wallColour?: string;
      /** No walls: a post at each free corner, drawn under the id of the point it stands at. */
      readonly open?: boolean;
    }
  | {
      readonly kind: "face";
      readonly pitch: number;
      /** Its own, sloped, its overhang included. */
      readonly area: number;
      /** Its area less the wall lines of the parts standing on it. */
      readonly moduleArea: number;
      /** The wall-line edge it rises from; none for a level face, a fixed one and one on a
       * level line. */
      readonly baseEdge?: Id;
      /** Without a base edge: the face its level line lies on, and how far in from that face's
       * own line. */
      readonly levelLine?: { readonly face: Id; readonly inset: number };
      /** What is known of it: its covering, unknown without, and its pitch confirmed, estimated
       * without. */
      readonly covering?: Covering;
      readonly pitchConfirmed?: boolean;
      /** Metres modules keep from its edges and from the wall lines of the parts on it: its own,
       * else 0.3. */
      readonly setback: number;
    }
  /** The points an edge runs between, and how far. */
  | {
      readonly kind: "edge";
      readonly from: Id;
      readonly to: Id;
      readonly length: number;
    }
  /** A point's plan position. */
  | { readonly kind: "point"; readonly x: number; readonly z: number }
  | {
      readonly kind: "wallItem";
      readonly part: Id;
      readonly edge: Id;
      readonly offset: number;
      readonly width: number;
      readonly needsNewPlace: boolean;
    }
  | OpeningValues
  /** A box, a cylinder, a tree or a hedge as stored, and the way its width or length runs. */
  | { readonly kind: "obstacle"; readonly obstacle: Obstacle; readonly along: Flat }
  | RoofItemValues
  | RoofItemDerived
  | BalconyValues
  | EquipmentValues
  | GroundEquipmentValues
  | GroundValues
  | ModuleDerived;

/** Meshes and derived values by element id: a roof face's mesh under the face's id, a wall's
 * under its wall-line edge's. */
export interface Reading {
  readonly meshes: ReadonlyMap<Id, Mesh>;
  readonly derived: ReadonlyMap<Id, Derived>;
}

/** What a call changed: the changed meshes and the touched elements' values. An empty mesh is
 * one that went while its element stays, as the wall over an edge whose part was deleted. */
export interface Answer {
  readonly created: readonly Id[];
  readonly deleted: readonly Id[];
  readonly changed: Reading;
  readonly warnings: readonly Notice[];
  /** The flow lines new or changed, and those gone, without points (#984). */
  readonly lines: readonly FlowLine[];
}

/** A refused call: the scene is as before it; the ids are drawn red. */
export interface Refused {
  readonly refused: Notice;
}

/** A rectangle on the ground as `placeRoof` takes it. */
export interface Rectangle {
  /** Its north-west corner before any turn: x and z. */
  readonly corner: readonly [number, number];
  readonly width: number;
  readonly depth: number;
  /** Degrees clockwise seen from above, from 0 to under 360. */
  readonly turn: number;
}

/** A place in the scene: x, y, z. */
export type Position = readonly [x: number, y: number, z: number];

/** A triangle's three corners. */
export type Triangle = readonly [Position, Position, Position];

/** A plan position: x and z. */
export type Flat = readonly [x: number, z: number];

/** Where Lay row would lay a module at a place on a face or railing side (#966). */
export interface Landing {
  /** A roof face, or with `side` a balcony. */
  readonly face: Id;
  readonly side?: RailingSide;
  readonly at: Flat;
  /** None: the face's field's, else portrait. */
  readonly orientation?: Orientation;
}

/** The module's place as a read carries one, and, where it would not fit, what a tap there
 * would be refused with, naming what is in its way. */
export interface Landed {
  readonly corner: Position;
  readonly across: Position;
  readonly up: Position;
  readonly refused?: Notice;
}

/** A ray in the scene, as a pointer casts it. */
export interface Ray {
  readonly origin: Position;
  /** Any length but none. */
  readonly direction: Position;
}

/** The nearest element a ray strikes. */
export interface Hit {
  /** A roof face's id (a fixed one's too), an opening's, a balcony's, an obstacle's, or a wall's:
   * its wall-line edge's, as its mesh is keyed. An obstacle is its own building and part. */
  readonly id: Id;
  readonly kind: Struck;
  readonly building: Id;
  readonly part: Id;
  readonly at: Position;
  /** On a wall: where. */
  readonly wallSpot?: WallSpot;
  /** On a module: its field. A module's part is its carrier's. */
  readonly field?: Id;
  /** On a balcony: the railing side struck; none on its slab. */
  readonly side?: RailingSide;
  /** On a module: its optimizer, where it has one, drawn as a marker on it. */
  readonly optimizer?: Id;
  /** On a module: its micro-inverter, where it has one, drawn as a marker on it. */
  readonly microInverter?: Id;
  /** On a module under a micro-inverter: the AC circuit that is wired into, where it is. */
  readonly acCircuit?: Id;
}

/** A place on a level and how far around it to look. */
export interface Reach {
  readonly place: Flat;
  /** What is drawn on, as a part stands; the ground without one. */
  readonly level?: Standing;
  /** Metres, seen from above. */
  readonly radius: number;
}

/** The snap candidates within reach, each nearest first. A part's points and edges lie on what
 * it stands on; a drawing's, on no part yet, on every level. */
export interface Nearby {
  /** Exact plan positions: a line drawn at one joins that point. */
  readonly points: readonly {
    readonly id: Id;
    readonly x: number;
    readonly z: number;
  }[];
  /** Where each edge's points are, its start first. */
  readonly edges: readonly {
    readonly id: Id;
    readonly ends: readonly [Flat, Flat];
  }[];
}

/** What kind an element is: a building, or what `Derived` names; a `wallItem` is only a place. */
export type ElementKind =
  | "building"
  | "part"
  | "face"
  | "edge"
  | "point"
  | "wallItem"
  | "roofItem"
  | "opening"
  | "roofChimney"
  | "roofWindow"
  | "existingPv"
  | "balcony"
  | "obstacle"
  | "groundSurface"
  | "carPlace"
  | "fence"
  | "moduleType"
  | "optimizerType"
  | "optimizer"
  | "microInverterType"
  | "microInverter"
  | "moduleField"
  | "rackField"
  | "module"
  | "string"
  | "acCircuit"
  | "inverter"
  | "battery"
  | "meter"
  | "wallbox"
  | "grid";

/** One element of the scene: ids and owners, no geometry. */
export interface Element {
  readonly id: Id;
  readonly kind: ElementKind;
  /** The building it is of; a building, and an obstacle, names itself. */
  readonly building: Id;
  /** The part it is of: a roof face's (a fixed one's too), a wall-line edge's (the last part over
   * it, whose wall is drawn under the edge's id, empty where nothing of it shows), its points', an
   * item's. None for a building, a part and a drawing's lines and points. */
  readonly part?: Id;
  /** A part's: what it stands on. */
  readonly standing?: Standing;
  /** An opening's, an obstacle's: which it is. */
  readonly opening?: OpeningKind;
  readonly obstacle?: ObstacleKind;
  /** A building's name, where it has one; a module type's; an optimizer's or micro-inverter's
   * type's, its maker and model; a string's; an AC circuit's. A device, a device type, a string
   * and an AC circuit name themselves as their building. */
  readonly name?: string;
  /** A module's: the field it is in. */
  readonly field?: Id;
  /** An equipment object's: the plant's device it stands for. */
  readonly device?: number;
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
