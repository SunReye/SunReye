// The handles of `resize` that size a whole building (ADR 31), as `crates/scene` reads them.

import type { Id } from "./names.d.ts";

/** What a building is sized by: a wall-line edge or corner, a face's pitch, a part's eave
 * height, or the pitch of a generated building's every face. */
export type BuildingHandle =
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
  | {
      /** A part's walls' top. Its faces keep their pitch, so its ridges go as far; a building
       * with a recipe is made again with every height gone as far. Refused for a part under
       * a fixed face (`fixed_face`). */
      readonly handle: "eaveHeight";
      readonly part: Id;
      /** The part's new eave height above what it stands on, as `read` gives it: above 0,
       * or 0 for a part on a face. */
      readonly value: number;
    }
  | {
      /** Every face of a generated building of one pitch, a ready roof or an L-house: made
       * again with its top where that pitch reaches, its generator arguments kept. Refused
       * for a building without them, or of a kind whose faces would not all share one pitch
       * over its rectangle (`wrong_kind`, naming it). */
      readonly handle: "roofPitch";
      /** Above 0 and under 90. */
      readonly value: number;
    };
