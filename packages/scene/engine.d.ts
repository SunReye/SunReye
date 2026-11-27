// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

/** An element's permanent id. */
export type Id = number;

/** A ready roof (ADR 35), by its German name. */
export type ReadyRoof = "satteldach" | "pultdach" | "flachdach" | "walmdach" | "zeltdach";

/** A named edit of the scene. Metres and degrees; +x east, -z north, +y up. */
export type Operation =
  | {
      /** A new roof item: only its place, no rule of its kind. Its building keeps its recipe. */
      readonly op: "addRoofItem";
      readonly part: Id;
      /** A roof face of the part, or a fixed one. */
      readonly face: Id;
      /** x and z; its height is its face's there. */
      readonly centre: readonly [number, number];
    }
  | {
      /** A new wall item: only its place, no rule of its kind. Its building keeps its recipe. One
       * that reaches past its edge's end is added needing a new place. */
      readonly op: "addWallItem";
      readonly part: Id;
      /** An edge of the part's wall line. */
      readonly edge: Id;
      /** Metres from the edge's start to the item's near end. */
      readonly offset: number;
      /** Metres along the edge, above 0. */
      readonly width: number;
    }
  | {
      /** Takes elements out: a part with its wall line, an edge with the parts whose wall line it
       * leaves open (their other edges stay as lines), a point as `deletePoint` does. */
      readonly op: "delete";
      /** Buildings, parts, faces, edges, points and items. Only a building takes its items along. */
      readonly ids: readonly Id[];
    }
  | {
      /** Joins the two edges at a point: the first by direction keeps its id, and faces that rose
       * from the two merge, the larger keeping its id. */
      readonly op: "deletePoint";
      readonly point: Id;
    }
  | {
      /** A chain of lines from click to click, joined to the drawing it touches: a building
       * without a part. Crossings split both lines; lines on top of each other are one. */
      readonly op: "drawLine";
      /** Each click's x and z. One exactly at a point already drawn joins it. */
      readonly points: readonly (readonly [number, number])[];
    }
  | {
      readonly op: "drawRectangle";
      /** Two opposite corners, each x and z. */
      readonly corners: readonly [readonly [number, number], readonly [number, number]];
      /** The walls' top above the ground. */
      readonly eaveHeight: number;
    }
  | {
      /** A new building of one part taken from a building model. Its roof faces are stored as
       * base edges and pitches where those give the model's roof within 1 mm, else kept fixed:
       * drawn, and refused in every edit of their shape (`fixed_face`). */
      readonly op: "importBuilding";
      /** The walls' corners in order, each x and z. */
      readonly wallLine: readonly (readonly [number, number])[];
      readonly eaveHeight: number;
      /** Each roof face's corners in order, each x, y, z. */
      readonly faces: readonly (readonly (readonly [number, number, number])[])[];
    }
  | {
      /** Splits an edge with a new point: the start piece keeps the edge's id. */
      readonly op: "insertPoint";
      readonly edge: Id;
      /** Metres from the edge's start, inside the edge. */
      readonly offset: number;
    }
  | {
      readonly op: "move";
      /** Buildings, parts and points, moved as one group. */
      readonly ids: readonly Id[];
      /** Along x and z. */
      readonly offset: readonly [number, number];
    }
  | ({
      /** Sizes a building: made again from its recipe where it has one, every element that
       * survives keeping its id, and stretched from its far side where it has none. */
      readonly op: "resize";
      readonly id: Id;
    } & (
      | {
          readonly handle: "edge";
          /** A wall-line edge, moved square to itself. */
          readonly edge: Id;
          /** Metres outward; inward under zero. */
          readonly value: number;
        }
      | {
          readonly handle: "corner";
          /** A wall-line point, moved with the two edges that meet in it. */
          readonly corner: Id;
          /** How far it goes along x and z. */
          readonly value: readonly [number, number];
        }
      | {
          /** The edit `setPitch` makes. */
          readonly handle: "pitch";
          readonly face: Id;
          /** Above 0 and under 90. */
          readonly value: number;
        }
    ))
  | {
      /** Makes a drawing's roof: every closed loop of the lines is a face, the lines round them
       * all the roof outline, the walls set in from it by each edge's overhang. The lines inside
       * solve the faces' pitches and are deleted. */
      readonly op: "roofFromLines";
      /** Lines of one drawing. */
      readonly edges: readonly Id[];
      /** The outline's lines that are eaves, each the base edge of the face it bounds; none
       * for a level roof. */
      readonly eaves?: readonly Id[];
      readonly eaveHeight: number;
      /** The roof's highest point over the wall line; a level roof has none. */
      readonly top?: number;
    }
  | {
      /** A point on a base edge moves that edge and its faces keep their pitch; a point on a
       * computed line keeps its height and its faces' pitches are solved. */
      readonly op: "movePoint";
      readonly point: Id;
      /** x and z. */
      readonly to: readonly [number, number];
    }
  | {
      readonly op: "rotate";
      /** Buildings, parts and points, turned as one group. */
      readonly ids: readonly Id[];
      /** x and z. */
      readonly centre: readonly [number, number];
      /** Degrees, clockwise seen from above. */
      readonly angle: number;
    }
  | {
      /** A new building under a ready roof, which it keeps as its recipe. */
      readonly op: "placeRoof";
      readonly roof: ReadyRoof;
      /** The wall line's north-west corner, before any turn. */
      readonly corner: readonly [number, number];
      /** The wall line's size along x, before any turn. */
      readonly width: number;
      /** The wall line's size along z, before any turn. */
      readonly depth: number;
      readonly eaveHeight: number;
      /** The roof's highest point over the wall line; a Flachdach has none. */
      readonly top: number;
      /** Degrees it is turned about its corner, clockwise seen from above; 0 without. */
      readonly turn?: number;
    }
  | {
      readonly op: "setOverhang";
      /** A roof-outline edge, named by the wall-line edge under it. */
      readonly edge: Id;
      /** How far the roof reaches past the wall, measured level; never negative. */
      readonly overhang: number;
    }
  | {
      /** Keeps the face's base edge and moves the ridge; drops the building's recipe. */
      readonly op: "setPitch";
      readonly face: Id;
      /** Above 0 and under 90. */
      readonly pitch: number;
    };

/** Triangles: x, y, z per corner and three corners per triangle, counter-clockwise seen from
 * outside. The arrays are the host's own. */
export interface Mesh {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** The values the engine derives for an element: metres, square metres, degrees. A part's
 * heights are over its wall line; a face's area is its own, sloped, overhang included. An item
 * reads where it is now, after every split, join and merge, and needs a new place where its
 * part, edge or face is gone or it reaches past its edge's end. */
export type Derived =
  | { readonly kind: "part"; readonly eaveHeight: number; readonly ridgeHeight: number }
  | { readonly kind: "face"; readonly pitch: number; readonly area: number }
  | { readonly kind: "edge"; readonly length: number }
  | {
      readonly kind: "wallItem";
      readonly part: Id;
      readonly edge: Id;
      readonly offset: number;
      readonly width: number;
      readonly needsNewPlace: boolean;
    }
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
  | "collapsing_face"
  | "crossing_face"
  | "drag_running"
  | "duplicate_id"
  | "fixed_face"
  | "id_beyond_counter"
  | "invalid_number"
  | "malformed_document"
  | "negative_overhang"
  | "no_base_edge"
  | "no_drag"
  | "no_outline"
  | "nothing_to_redo"
  | "nothing_to_undo"
  | "other_operation"
  | "overhang_shrunk"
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

/** One scene in the engine's memory. A call the engine cannot read throws. During a drag every
 * call but `preview`, `commit`, `cancel` and `save` is refused. */
/** A rectangle on the ground as `placeRoof` takes it. */
export interface Rectangle {
  /** Its north-west corner before any turn: x and z. */
  readonly corner: readonly [number, number];
  readonly width: number;
  readonly depth: number;
  /** Degrees clockwise seen from above, from 0 to under 360. */
  readonly turn: number;
}

export interface Engine {
  /** Replaces the scene with a saved document's and forgets the undo history. */
  load(document: string): Answer | Refused;
  /** The scene as one document: during a drag, as last previewed. */
  save(): string;
  /** One operation as one undo step. */
  apply(operation: Operation): Answer | Refused;
  /** Begins a drag of an operation and shows it. Refused, no drag begins. */
  begin(operation: Operation): Answer | Refused;
  /** Shows the drag's operation with new arguments, run on the scene from before the drag; the
   * answer is what changed since the last one shown. Refused, the last valid preview stays. */
  preview(operation: Operation): Answer | Refused;
  /** Ends the drag as one undo step; the answer is empty. */
  commit(): Answer | Refused;
  /** Ends the drag with the scene as before it began. */
  cancel(): Answer | Refused;
  /** Takes back one of the last 200 steps. No id it deletes is given out again. */
  undo(): Answer | Refused;
  redo(): Answer | Refused;
  /** The current meshes and values of `ids` and of what they are made of. */
  read(ids: readonly Id[]): Reading | Refused;
  /** The smallest rectangle around the points of `ids` (buildings, parts or points), to place a
   * ready roof on. It edits nothing and is no undo step. */
  rectangle(ids: readonly Id[]): Rectangle | Refused;
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
