// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

import type {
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

export type * from "./operation.d.ts";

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
  readonly finishes?: readonly { readonly finish: Finish; readonly count: number }[];
}

/** The values the engine reads for an element: metres, square metres, degrees. A point reads
 * where it is and an edge its ends, so a host draws a drawing from its answers alone. A part's
 * heights are over its wall line, measured from what it stands on; a face's area is its own, sloped, overhang included. An item
 * reads where it is now, after every split, join and merge, and needs a new place where its
 * part, edge or face is gone, it reaches past its edge's end or its part is open, and an opening
 * also where it breaks its rule there: above its wall's top edge, a door off the ground, or
 * sharing wall with an opening of a lower id. */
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
    }
  /** The points an edge runs between, and how far. */
  | { readonly kind: "edge"; readonly from: Id; readonly to: Id; readonly length: number }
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
  | {
      /** A window or a door: a wall item with a size. Its mesh is under its id. */
      readonly kind: "opening";
      readonly opening: OpeningKind;
      readonly part: Id;
      readonly edge: Id;
      readonly offset: number;
      readonly width: number;
      readonly height: number;
      /** Metres from the wall's foot under it, at its highest, to its lower side. */
      readonly sill: number;
      /** Its lower corner at the edge's start side, on the wall; none where its wall is gone. */
      readonly at?: Position;
      /** The level direction its wall runs, one long: to the right seen from outside. */
      readonly along?: Flat;
      readonly needsNewPlace: boolean;
    }
  /** A box, a cylinder, a tree or a hedge as stored, and the way its width or length runs. */
  | { readonly kind: "obstacle"; readonly obstacle: Obstacle; readonly along: Flat }
  | {
      readonly kind: "roofItem";
      readonly part: Id;
      readonly face: Id;
      readonly centre: readonly [number, number];
      readonly needsNewPlace: boolean;
    };

/** Meshes and derived values by element id: a roof face's mesh under the face's id, a wall's
 * under its wall-line edge's. */
export interface Reading {
  readonly meshes: ReadonlyMap<Id, Mesh>;
  readonly derived: ReadonlyMap<Id, Derived>;
}

/** Why the engine refused, for the host to word. */
export type Code =
  | "above_wall_top"
  | "collapsing_face"
  | "crossing_face"
  | "crown_on_ground"
  | "door_off_ground"
  | "drag_running"
  | "duplicate_id"
  | "fixed_face"
  | "id_beyond_counter"
  | "invalid_colour"
  | "invalid_name"
  | "invalid_number"
  | "malformed_document"
  | "negative_overhang"
  | "no_base_edge"
  | "no_drag"
  | "no_outline"
  | "no_room"
  | "nothing_to_redo"
  | "nothing_to_undo"
  | "off_face"
  | "open_part"
  | "other_operation"
  | "overhang_shrunk"
  | "overlapping_opening"
  | "overlapping_part"
  | "past_wall_end"
  | "touching_building"
  | "unknown_field"
  | "unknown_format_version"
  | "unknown_id"
  | "wrong_kind";

/** A code and the elements it is about. */
export interface Notice {
  readonly code: Code;
  readonly ids: readonly Id[];
}

/** What a call changed: the changed meshes and the touched elements' values. An empty mesh is
 * one that went while its element stays, as the wall over an edge whose part was deleted. */
export interface Answer {
  readonly created: readonly Id[];
  readonly deleted: readonly Id[];
  readonly changed: Reading;
  readonly warnings: readonly Notice[];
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

/** A plan position: x and z. */
export type Flat = readonly [x: number, z: number];

/** A ray in the scene, as a pointer casts it. */
export interface Ray {
  readonly origin: Position;
  /** Any length but none. */
  readonly direction: Position;
}

/** What kind of element a ray strikes: only these have a surface. An opening is struck in front
 * of its wall. */
export type Struck = "face" | "wall" | "opening" | "obstacle";

/** The nearest element a ray strikes. */
export interface Hit {
  /** A roof face's id (a fixed one's too), an opening's, an obstacle's, or a wall's: its wall-line
   * edge's, as its mesh is keyed. An obstacle is its own building and part. */
  readonly id: Id;
  readonly kind: Struck;
  readonly building: Id;
  readonly part: Id;
  readonly at: Position;
  /** On a wall: where. */
  readonly wallSpot?: WallSpot;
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
  readonly points: readonly { readonly id: Id; readonly x: number; readonly z: number }[];
  /** Where each edge's points are, its start first. */
  readonly edges: readonly { readonly id: Id; readonly ends: readonly [Flat, Flat] }[];
}

/** What kind an element is: a building, or what `Derived` names. A `wallItem` is one that is only
 * a place. */
export type ElementKind =
  | "building"
  | "part"
  | "face"
  | "edge"
  | "point"
  | "wallItem"
  | "roofItem"
  | "opening"
  | "obstacle";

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
  /** A building's name, where it has one. */
  readonly name?: string;
}

/** One scene in the engine's memory. A call the engine cannot read throws. During a drag every
 * call but `preview`, `commit`, `cancel`, `pick`, `nearby` and `elements` is refused. */
export interface Engine {
  /** Replaces the scene with a saved document's and forgets the undo history. */
  load(document: string): Answer | Refused;
  /** The scene as one document. */
  save(): string | Refused;
  /** One operation as one undo step. */
  apply(operation: Operation): Answer | Refused;
  /** Begins a drag of an operation and shows it. Refused, no drag begins. */
  begin(operation: Operation): Answer | Refused;
  /** Shows the drag's operation with new arguments, run on the scene from before the drag; the
   * answer is what changed since the last one shown. Refused, the last valid preview stays. */
  preview(operation: Operation): Answer | Refused;
  /** Ends the drag as one undo step; the answer is empty. */
  commit(): Answer | Refused;
  /** Ends the drag with the scene as before it began. No id it showed is given out again. */
  cancel(): Answer | Refused;
  /** Takes back one of the last 200 steps. No id it deletes is given out again. */
  undo(): Answer | Refused;
  redo(): Answer | Refused;
  /** The current meshes and values of `ids` and of what they are made of. */
  read(ids: readonly Id[]): Reading | Refused;
  /** The smallest rectangle around the points of `ids` (buildings, parts or points), to place a
   * ready roof on. It edits nothing and is no undo step. */
  rectangle(ids: readonly Id[]): Rectangle | Refused;
  /** What a ray strikes first, and where; null where it strikes nothing. What lies in front
   * blocks. It edits nothing and is no undo step. During a drag it answers the scene as last
   * previewed, passing through what the drag moves, its ids and what they are made of. */
  pick(ray: Ray): Hit | null | Refused;
  /** The points and edges within reach of a place on a level, the snap candidates. It edits
   * nothing and is no undo step. During a drag it answers the scene as last previewed, leaving
   * out what the drag moves, its ids and what they are made of. */
  nearby(reach: Reach): Nearby | Refused;
  /** Every element of the scene by id: its kind, building and part, and each part's standing.
   * It edits nothing and is no undo step. During a drag it
   * lists the scene as last previewed and leaves nothing out. */
  elements(): readonly Element[];
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
