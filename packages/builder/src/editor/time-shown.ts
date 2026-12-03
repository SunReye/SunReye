// What the time slider shows (ADR 35 *Time slider*, *The sun*, *Light*): the instant, what it tells
// of the strings' production where docked, and whether it lights the studio.
import type { Sun } from "@sunreye/scene";
import type { Play } from "./play.ts";
import type { Source, StringPower } from "./production.ts";
import type { Wall } from "./zoned.ts";

/** Where the strings' production comes from at the slider's instant, and what it is. */
export interface Told {
  readonly source: Source;
  /** Each string's watts; none before the first answer, and for a string with no value then. */
  readonly strings?: readonly StringPower[];
  /** The day is still read, or the clear sky computed, for this instant. */
  readonly computing?: true;
}

/** A plant-local day and time, and the instant and the sun they name. */
export interface Moment extends Wall {
  /** Seconds since 1970, UTC. */
  readonly unix: number;
  readonly sun: Sun;
}

/** The slider as the view shows it: while Jahr tweens, its sun between two days'. */
export type TimeShown = Moment &
  Partial<Told> & {
    /** The plant's day now, which *Heute* picks. */
    readonly today: string;
    readonly playing?: Play["kind"];
    /** The filter in force keeps time: docked above the view bar, it tells production. */
    readonly docked: boolean;
    /** The studio is lit from this instant: docked, or once the sun was moved; else it keeps its
     * fixed afternoon (ADR 35 *Light*). */
    readonly lit: boolean;
  };

/** What a shown slider differs by: anything else follows from these. */
export const SHOWN = [
  "unix",
  "sun",
  "source",
  "strings",
  "computing",
  "playing",
  "today",
  "docked",
  "lit",
] as const;
