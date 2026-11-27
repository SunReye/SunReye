// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

/** An element's permanent id. */
export type Id = number;

/** A named edit of the scene. Metres; +x east, -z north, +y up. */
export type Operation =
  | {
      readonly op: "drawRectangle";
      /** Two opposite corners, each x and z. */
      readonly corners: readonly [readonly [number, number], readonly [number, number]];
      /** The walls' top above the ground. */
      readonly eaveHeight: number;
    }
  | {
      readonly op: "move";
      /** Buildings, parts and points, moved as one group. */
      readonly ids: readonly Id[];
      /** Along x and z. */
      readonly offset: readonly [number, number];
    }
  | {
      readonly op: "rotate";
      /** Buildings, parts and points, turned as one group. */
      readonly ids: readonly Id[];
      /** x and z. */
      readonly centre: readonly [number, number];
      /** Degrees, clockwise seen from above. */
      readonly angle: number;
    };

/** Triangles: x, y, z per corner and three corners per triangle, counter-clockwise seen from
 * outside. The arrays are the host's own. */
export interface Mesh {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** The values the engine derives for an element: metres, square metres, degrees. */
export type Derived =
  | { readonly kind: "part"; readonly eaveHeight: number; readonly ridgeHeight: number }
  | { readonly kind: "face"; readonly pitch: number; readonly area: number }
  | { readonly kind: "edge"; readonly length: number };

/** Meshes and derived values by element id: a roof face's mesh under the face's id, a wall's
 * under its wall-line edge's. */
export interface Reading {
  readonly meshes: ReadonlyMap<Id, Mesh>;
  readonly derived: ReadonlyMap<Id, Derived>;
}

/** Why the engine refused, for the host to word. */
export type Code =
  | "collapsing_face"
  | "drag_running"
  | "duplicate_id"
  | "id_beyond_counter"
  | "invalid_number"
  | "malformed_document"
  | "no_drag"
  | "nothing_to_redo"
  | "nothing_to_undo"
  | "other_operation"
  | "unknown_field"
  | "unknown_format_version"
  | "unknown_id"
  | "wrong_kind";

/** A code and the elements it is about. */
export interface Notice {
  readonly code: Code;
  readonly ids: readonly Id[];
}

/** What a call changed: the changed meshes and the touched elements' values. */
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
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
