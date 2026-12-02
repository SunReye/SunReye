// What the engine's `set` operation sets (ADR 31), as `crates/scene` reads it.

import type { FenceFinish, SurfaceFinish } from "./ground.d.ts";
import type { Id, Orientation } from "./names.d.ts";

/** What a roof face is covered with: a note only, every face is drawn and shades alike. */
export type Covering = "tiles" | "slate" | "sheetMetal" | "bitumen" | "glass";

/** Whether a glass opening glows at night: by the rule (the front door's fanlight and about
 * three windows in five), every night, or never. */
export type Light = "auto" | "on" | "off";

/** What `set` sets, and on which kind; without a value it is cleared. */
export type Property =
  | {
      /** A building's label: not blank, at most 80 characters (`invalid_name`). Without one an
       * editor numbers the building. A string's or an AC circuit's name, which it keeps
       * (`invalid_name`). */
      readonly property: "name";
      readonly value?: string;
    }
  | {
      /** A part's tint for its roof faces, `#rrggbb` (`invalid_colour`). Without one a roof is
       * grey. */
      readonly property: "roofColour";
      readonly value?: string;
    }
  | {
      /** A part's tint for its walls, `#rrggbb` (`invalid_colour`). Without one a wall is clay. */
      readonly property: "wallColour";
      readonly value?: string;
    }
  | {
      /** A part's open mark: no walls, a post at each free corner, one on no other part's wall
       * line; its roof as any part's. Its wall items need a new place until it is cleared. */
      readonly property: "open";
      readonly value?: boolean;
    }
  | {
      /** A roof face's covering, a fixed face's too; unknown without one. */
      readonly property: "covering";
      readonly value?: Covering;
    }
  | {
      /** A roof face's pitch measured, not estimated; estimated without. A typed pitch leaves it
       * as it was. */
      readonly property: "pitchConfirmed";
      readonly value?: boolean;
    }
  | {
      /** A ground surface's or a fence's finish, one of its kind's (`wrong_kind`); it always has
       * one. */
      readonly property: "finish";
      readonly value: SurfaceFinish | FenceFinish;
    }
  | {
      /** A car place's EVCC loadpoint device, or a string's inverter, by the core's device id:
       * the engine does not check it. Without one a car shows nowhere, a string is on no input. */
      readonly property: "device";
      readonly value?: number;
    }
  | {
      /** A car place's car's paint, `#rrggbb` (`invalid_colour`); the host's default without. */
      readonly property: "colour";
      readonly value?: string;
    }
  | {
      /** A car place's uploaded body, its SHA-256 in lowercase hex (`invalid_body`); the default
       * body without. */
      readonly property: "body";
      readonly value?: string;
    }
  | {
      /** A window's, a French window's or a front door's night light; auto without one. A garage
       * door has no glass (`wrong_kind`). */
      readonly property: "light";
      readonly value?: Light;
    }
  | {
      /** A roof face's setback, a fixed face's too: metres modules keep from its edges and from
       * the wall lines of the parts on it, not under 0 (`invalid_number`). Without one, 0.3 m. */
      readonly property: "setback";
      readonly value?: number;
    }
  | {
      /** A string's MPPT input, from 1 (`invalid_number`): the engine does not check it against
       * its inverter. Without one the string is on no input. */
      readonly property: "input";
      readonly value?: number;
    }
  | {
      /** A string's loss in %, from 0 to under 100 (`invalid_number`); 0 without. */
      readonly property: "loss";
      readonly value?: number;
    }
  | {
      /** A typed string's module count, at most 65535 (`invalid_number`). */
      readonly property: "count";
      readonly value?: number;
    }
  | {
      /** A typed string's tilt in degrees, 0 to 90 (`invalid_number`); a rack field's, below 90,
       * its modules made again. */
      readonly property: "tilt";
      readonly value?: number;
    }
  | {
      /** A rack field's row spacing, metres from one row's front to the next's seen from above;
       * refused `rows_touch` where its rows would touch. Its modules are made again. */
      readonly property: "spacing";
      readonly value: number;
    }
  | {
      /** A rack field's rows, single or in pairs back to back (ADR 35 *Racks*). Switching them
       * sets the tilt (10° back to back, else 15°) and the spacing (a pair's depth and 30 cm, else
       * the usual); a `tilt` or `spacing` sent here wins. */
      readonly property: "backToBack";
      readonly value?: boolean;
      readonly tilt?: number;
      readonly spacing?: number;
    }
  | {
      /** A rack field's places left out, each `[row, column]`; every other place holds a module,
       * one brought back taking a new id. Cleared, none is left out. A place past its grid is
       * `invalid_number`. */
      readonly property: "leftOut";
      readonly value?: readonly (readonly [number, number])[];
    }
  | {
      /** A typed string's azimuth in degrees, −180 to 180: 0 south, −90 east, 90 west. */
      readonly property: "azimuth";
      readonly value?: number;
    }
  | {
      /** A module's, turning it a quarter about its own centre; a field's, the one a new module
       * takes, its modules left as they lie; a rack field's, its modules made again. Refused where
       * a module would not fit, as Lay row's row is. */
      readonly property: "orientation";
      readonly value: Orientation;
    }
  | {
      /** A field's or a rack field's module type, for all its modules at once, each keeping its
       * place, refused where a module would not fit; a typed string's, cleared on a string only (`no_module_type` on a
       * field). An id of another kind is `wrong_kind`, an unknown one `unknown_id`, naming it. */
      readonly property: "moduleType";
      readonly value?: Id;
    }
  | {
      /** An optimizer's type: one the document carries serving as many modules as it has, else
       * `modules_left_over` naming the optimizer. An id of another kind is `wrong_kind`. */
      readonly property: "optimizerType";
      readonly value: Id;
    }
  | {
      /** A micro-inverter's type: one the document carries serving as many modules as it has,
       * else `modules_left_over` naming the micro-inverter. An id of another kind is
       * `wrong_kind`. */
      readonly property: "microInverterType";
      readonly value: Id;
    };
