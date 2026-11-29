// Obstacles on the ground (ADR 35), as `crates/scene` stores, adds and reads them.

/** A tree's crown: a broadleaf's a ball whose top is the tree's height, a conifer's a cone from a
 * fifth of its height to its top. Either stands on a trunk a tenth of its radius. */
export type Crown = "broadleaf" | "conifer";

/** Which obstacle an element is. */
export type ObstacleKind = "box" | "cylinder" | "tree" | "hedge";

/** An obstacle as the engine stores and reads it, metres and degrees. A box and a hedge stand from
 * their corner, their width or length along x and their depth along z before their rotation,
 * clockwise from +x seen from above, 0 to under 360; a cylinder and a tree about their centre. */
export type Obstacle =
  | {
      readonly kind: "box";
      readonly corner: readonly [number, number];
      readonly width: number;
      readonly depth: number;
      readonly height: number;
      readonly rotation: number;
    }
  | {
      readonly kind: "cylinder";
      readonly centre: readonly [number, number];
      readonly radius: number;
      readonly height: number;
    }
  | {
      readonly kind: "tree";
      readonly crown: Crown;
      readonly centre: readonly [number, number];
      /** The crown's. */
      readonly radius: number;
      /** Its top's. */
      readonly height: number;
    }
  | {
      readonly kind: "hedge";
      readonly corner: readonly [number, number];
      readonly length: number;
      readonly depth: number;
      readonly height: number;
      readonly rotation: number;
    };

/** An obstacle `add` adds, its middle at its place. A size left out is its kind's usual one: a box
 * 4 × 1 m and 2 m high, a cylinder 0.3 m in radius and 8 m high, a tree's crown 2 m in radius under
 * a top 8 m up, a hedge 8 × 0.8 m and 1.8 m high. Refused where a size is no positive number
 * (`invalid_number`) or a broadleaf's crown would reach the ground (`crown_on_ground`). */
export type AddedObstacle =
  | {
      readonly kind: "box";
      readonly width?: number;
      readonly depth?: number;
      readonly height?: number;
    }
  | { readonly kind: "cylinder"; readonly radius?: number; readonly height?: number }
  | {
      readonly kind: "tree";
      /** A broadleaf without one. */
      readonly crown?: Crown;
      readonly radius?: number;
      readonly height?: number;
    }
  | {
      readonly kind: "hedge";
      readonly length?: number;
      readonly depth?: number;
      readonly height?: number;
    };
