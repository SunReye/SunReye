// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

import type { Id, Operation } from "./operation.d.ts";

export type { Id, Operation, ReadyDormer, ReadyRoof, Standing, Template } from "./operation.d.ts";

/** Triangles: x, y, z per corner and three corners per triangle, counter-clockwise seen from
 * outside. The arrays are the host's own. */
export interface Mesh {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** The values the engine reads for an element: metres, square metres, degrees. A point reads
 * where it is and an edge its ends, so a host draws a drawing from its answers alone. A part's
 * heights are over its wall line, measured from what it stands on; a face's area is its own, sloped, overhang included. An item
 * reads where it is now, after every split, join and merge, and needs a new place where its
 * part, edge or face is gone or it reaches past its edge's end. */
export type Derived =
  | { readonly kind: "part"; readonly eaveHeight: number; readonly ridgeHeight: number }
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
  | "off_face"
  | "other_operation"
  | "overhang_shrunk"
  | "overlapping_part"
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

/** One scene in the engine's memory. A call the engine cannot read throws. During a drag every
 * call but `preview`, `commit` and `cancel` is refused. */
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
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
