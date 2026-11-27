// The geometry engine's calls and answers (ADRs 30, 31), as `crates/scene` gives them.

/** An element's permanent id. */
export type Id = number;

/** A ready roof (ADR 35), by its German name. */
export type ReadyRoof = "satteldach" | "pultdach" | "flachdach" | "walmdach" | "zeltdach";

/** A named edit of the scene. Metres and degrees; +x east, -z north, +y up. */
export type Operation =
  | {
      readonly op: "drawRectangle";
      /** Two opposite corners, each x and z. */
      readonly corners: readonly [readonly [number, number], readonly [number, number]];
      /** The walls' top above the ground. */
      readonly eaveHeight: number;
    }
  | {
      /** A new building under a ready roof, which it keeps as its recipe. */
      readonly op: "placeRoof";
      readonly roof: ReadyRoof;
      /** The wall line's corner of least x and z. */
      readonly corner: readonly [number, number];
      /** The wall line's size along x. */
      readonly width: number;
      /** The wall line's size along z. */
      readonly depth: number;
      readonly eaveHeight: number;
      /** The roof's highest point over the wall line; a Flachdach has none. */
      readonly top: number;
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
 * heights are over its wall line; a face's area is its own, sloped, overhang included. */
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
  | "negative_overhang"
  | "no_base_edge"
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
