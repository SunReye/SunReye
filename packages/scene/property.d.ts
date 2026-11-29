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
    }
  | {
      /** A part's open mark: no walls, a post at each free corner, one on no other part's wall
       * line; its roof as any part's. Its wall items need a new place until it is cleared. */
      readonly property: "open";
      readonly value?: boolean;
    };
