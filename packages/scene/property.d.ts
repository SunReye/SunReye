// What the engine's `set` operation sets (ADR 31), as `crates/scene` reads it.

/** What `set` sets, and on which kind; without a value it is cleared. */
export type Property =
  | {
      /** A building's label: not blank, at most 80 characters (`invalid_name`). Without one an
       * editor numbers the building. */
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
    };
