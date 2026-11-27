// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

/** An element's permanent id. */
export type Id = number;

/** A named edit of the scene. Metres; +x east, -z north, +y up. */
export type Operation = {
  readonly op: "drawRectangle";
  /** Two opposite corners, each x and z. */
  readonly corners: readonly [readonly [number, number], readonly [number, number]];
  /** The walls' top above the ground. */
  readonly eaveHeight: number;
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
  | "duplicate_id"
  | "id_beyond_counter"
  | "invalid_number"
  | "malformed_document"
  | "unknown_field"
  | "unknown_format_version"
  | "unknown_id";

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

/** One scene in the engine's memory. A call the engine cannot read throws. */
export interface Engine {
  /** Replaces the scene with a saved document's. */
  load(document: string): Answer | Refused;
  /** The scene as one document. */
  save(): string;
  apply(operation: Operation): Answer | Refused;
  /** The current meshes and values of `ids` and of what they are made of. */
  read(ids: readonly Id[]): Reading | Refused;
}

/** A new engine with an empty scene, in an instance of the `pv` WASM artifact
 * (`@sunreye/pv-wasm/pv.wasm`). */
export declare function openEngine(exports: Readonly<WebAssembly.Exports>): Engine;
