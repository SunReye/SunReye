// The engine's named operations (ADR 31), as `crates/scene` reads them.

import type {
  AddedObject,
  AddedPlace,
  BalconyHandle,
  GroundHandle,
  Id,
  ReadyDormer,
  ReadyRoof,
  Standing,
  Template,
} from "./names.d.ts";
import type { ExtendFence } from "./ground.d.ts";
import type { FieldHandle, ModuleOperation } from "./module.d.ts";
import type { PointOperation } from "./points.d.ts";
import type { Property } from "./property.d.ts";

export type { Covering, Light, Property } from "./property.d.ts";

export type * from "./names.d.ts";

/** A named edit of the scene. Metres and degrees; +x east, -z north, +y up. */
export type Operation =
  | {
      /** A new object of a kind at its place: an opening or a balcony on a wall. Its building keeps
       * its recipe. Refused past its wall's ends (`past_wall_end`), above its wall's top edge
       * (`above_wall_top`), a door off the ground (`door_off_ground`) or sharing wall with another
       * item (`overlapping_opening`, `overlapping_balcony`), naming the wall's edge or the item. */
      readonly op: "add";
      readonly object: AddedObject;
      readonly place: AddedPlace;
    }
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
      /** A chain of lines from click to click, joined to the drawing it touches: a building
       * without a part. Crossings split both lines; lines on top of each other are one. */
      readonly op: "drawLine";
      /** Each click's x and z. One exactly at a point already drawn joins it. */
      readonly points: readonly (readonly [number, number])[];
    }
  | {
      /** A new building of one flat-roofed part. Refused where its walls would touch another
       * building's (`touching_building`, naming that building). */
      readonly op: "drawRectangle";
      /** Two opposite corners, each x and z. */
      readonly corners: readonly [readonly [number, number], readonly [number, number]];
      /** The walls' top above the ground. */
      readonly eaveHeight: number;
    }
  | {
      /** Copies buildings, parts and obstacles, each under ids of its own, which the answer names as
       * created. The copies stand 1 m east past the originals' far side, or 1 m past whatever
       * building stands in the way there, and so on: a place is never refused. A copied
       * building keeps its recipe and its items; a copied part stays a part of its building,
       * whose recipe goes, and takes the parts standing on its faces along. A dormer's copy
       * stands on the same face, past any part there it would share ground with; one landing
       * off its face answers a warning (`off_face`, naming the copy and the face). */
      readonly op: "duplicate";
      /** Buildings and parts, copied as one group; or roof chimneys, each to the first free place
       * to its right on its face, else nearest its middle (`no_room` without). */
      readonly ids: readonly Id[];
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
      /** Refused where it makes a building touch another it stood clear of (`touching_building`,
       * naming the buildings in the way), and where it lays a part onto another standing on its
       * face (`overlapping_part`, naming both). An item on a wall is refused where it breaks its
       * rule as `add` refuses it, naming it first; dragged, it stops at its wall's ends and under
       * its top edge, and a door stays on the ground. An obstacle's corner or centre goes along. */
      readonly op: "move";
      /** Buildings, parts and points, moved as one group; or openings and balconies, each along its
       * own wall as far as the offset goes that way, and never to another; or roof chimneys, each
       * in its face, dragged slid along its edge; or modules, each named or of a field named,
       * in their face's plane, each face's group snapped as Lay row's first module is, refused
       * where one would not fit as `layRow` refuses a module. A roof item or a part moved onto
       * modules removes those it covers. */
      readonly ids: readonly Id[];
      /** Along x and z. */
      readonly offset: readonly [number, number];
      /** Metres up its wall, for what stands on one only; 0 without. */
      readonly up?: number;
    }
  | ({
      /** Sizes a building: made again from its recipe where it has one, every element that
       * survives keeping its id, and stretched from its far side where it has none. Refused
       * where it makes the building touch another it stood clear of (`touching_building`,
       * naming the buildings in the way). Or sizes an opening or a balcony by its own handles: a
       * typed size that breaks its rule is refused as `add` refuses it, naming the item first;
       * dragged, it is kept on its wall and under its top edge, and no smaller than 0.4 m. */
      readonly op: "resize";
      /** The building, or the item. */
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
        }
      | {
          /** An opening's or a balcony's width: its far side goes, its near end stays. A roof
           * chimney's or window's: its right side goes. */
          readonly handle: "width";
          readonly value: number;
        }
      | {
          /** An opening's height: its upper side goes. A roof chimney's: its top goes. */
          readonly handle: "height";
          readonly value: number;
        }
      | {
          /** An opening's sill in metres: it goes up or down its wall as it is. */
          readonly handle: "sill";
          readonly value: number;
        }
      | BalconyHandle
      | GroundHandle
      | FieldHandle
    ))
  | {
      /** Makes one part of drawn lines: every closed loop of them is a face, the lines round them
       * all the roof outline, the walls set in from it by each edge's overhang. The lines inside
       * solve the faces' pitches and are deleted; lines not named stay for a further part. Refused
       * where the walls would touch another building's (`touching_building`, naming the lines'
       * building, then the other). */
      readonly op: "roofFromLines";
      /** Lines of one building that no wall stands on. */
      readonly edges: readonly Id[];
      /** The outline's lines that are eaves, each the base edge of the face it bounds; none
       * for a level roof. */
      readonly eaves?: readonly Id[];
      /** The outline's lines another part stands beyond: no overhang there. */
      readonly steps?: readonly Id[];
      readonly eaveHeight: number;
      /** The roof's highest point over the wall line; a level roof has none. */
      readonly top?: number;
      /** What the part stands on, from where its eave height and top are measured; the ground
       * without one. On a face the part becomes its building's, with what is left of the
       * drawing, and may have an eave height of 0. */
      readonly standing?: Standing;
    }
  | {
      /** Refused where it makes a building touch another it stood clear of (`touching_building`,
       * naming the buildings in the way) or lays a part onto another standing on its face
       * (`overlapping_part`, naming both). A box and a hedge add the angle to their rotation. */
      readonly op: "rotate";
      /** Buildings, parts, points and ground items as one group; or roof items, each alone; or
       * modules, each a quarter about its own centre for an odd number of whole quarters the
       * angle rounds to, refused where one would not fit. A field does not turn (`wrong_kind`). */
      readonly ids: readonly Id[];
      /** x and z. */
      readonly centre: readonly [number, number];
      /** Degrees, clockwise seen from above. */
      readonly angle: number;
    }
  | {
      /** A new part standing on a roof face of another part, its front toward the face's low
       * side and its top meeting the face at its back. Its building's recipe goes. Refused off
       * its face (`off_face`), on a face without slope (`wrong_kind`), not fitting its size
       * (`invalid_number`) or where its walls would stand on ground another part on the face
       * stands on (`overlapping_part`, naming those parts). */
      readonly op: "placeDormer";
      readonly dormer: ReadyDormer;
      readonly face: Id;
      /** The middle of its wall line, x and z. A Zwerchhaus stands on the face's eave: its
       * middle tells only where along it. */
      readonly middle: readonly [number, number];
      /** Across the face's slope. */
      readonly width: number;
      /** Up the face, measured level. */
      readonly depth: number;
      /** Its front eave above the face under it, between the face and its top; halfway
       * without one. A Flachdachgaube and a Zwerchhaus take none. */
      readonly eaveHeight?: number;
    }
  | {
      /** A new building under a ready roof, which it keeps as its recipe. Refused where its walls
       * would touch, cross, lie in or lie round another building's (`touching_building`, naming
       * that building). */
      readonly op: "placeRoof";
      readonly roof: ReadyRoof;
      /** The wall line's north-west corner, before any turn. */
      readonly corner: readonly [number, number];
      /** The wall line's size along x, before any turn. */
      readonly width: number;
      /** The wall line's size along z, before any turn. */
      readonly depth: number;
      readonly eaveHeight: number;
      /** The roof's highest point over the wall line; a Flachdach has none. Left out where a
       * pitch is given. */
      readonly top?: number;
      /** Degrees, above 0 and under 90, in place of a top: the top is worked out from the
       * rectangle and kept as the recipe's argument (35° is 35°). Only for a kind whose faces
       * all share one pitch over this rectangle: a Satteldach, Pultdach, Walmdach, Sheddach or
       * Schmetterlingsdach, a Zeltdach on a square and a Krüppelwalmdach no deeper than wide;
       * any other is refused (`wrong_kind`), a pitch beside a top too (`invalid_number`). */
      readonly pitch?: number;
      /** Degrees it is turned about its corner, clockwise seen from above; 0 without. */
      readonly turn?: number;
    }
  | {
      /** A new building from a template, made by a generator whose recipe it keeps: Resize makes
       * it again. Refused where its walls would touch another building's (`touching_building`,
       * naming that building). An empty scene needs no call. */
      readonly op: "placeTemplate";
      readonly template: Template;
      /** Its wall line's north-west corner, before any turn. */
      readonly corner: readonly [number, number];
      /** Degrees it is turned about its corner, clockwise seen from above; 0 without. */
      readonly turn?: number;
    }
  | ({
      /** Sets one property of every element named, in one undo step; no value clears it. An id
       * whose kind has not the property is refused (`wrong_kind`); it changes no shape and keeps
       * a recipe. */
      readonly op: "set";
      readonly ids: readonly Id[];
    } & Property)
  | {
      readonly op: "setOverhang";
      /** A roof-outline edge, named by the wall-line edge under it. */
      readonly edge: Id;
      /** How far the roof reaches past the wall, measured level; never negative. */
      readonly overhang: number;
    }
  | {
      /** Keeps the face's base edge, or the level line it rises from, and moves the ridge; drops the
       * building's recipe. A level face has no pitch (`no_base_edge`). A whole generated building
       * keeps its recipe by Resize's `roofPitch`. */
      readonly op: "setPitch";
      readonly face: Id;
      /** Above 0 and under 90. */
      readonly pitch: number;
    }
  | PointOperation
  | ExtendFence
  | ModuleOperation;
