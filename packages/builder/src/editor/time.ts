// The time slider (ADR 35 *Time slider*, #1003): a plant-local day and time that move the sun as
// pv reckons it, with each string's production for that instant, where the filter in force keeps
// time and the host knows where the plant stands. A viewer is handed no place, so for one the sun
// stays put and no clear sky runs. Nothing here changes the scene.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the page's results change in place. */
import type { Engine, Sun } from "@sunreye/scene";
import type { Results } from "../results/service.ts";
import type { Filter } from "./filter.ts";
import {
  clearPower,
  Days,
  powerAt,
  sourceOf,
  type Production,
  type Source,
  type StringPower,
} from "./production.ts";
import { instantOf, wallOf, type Wall } from "./zoned.ts";

export type { Production } from "./production.ts";

/** Where the plant stands, the admin's (ADR 9). */
export interface Place {
  readonly latitude: number;
  readonly longitude: number;
}

/** Where the strings' production comes from at the slider's instant, and what it is. */
interface Told {
  readonly source: Source;
  /** Each string's watts; none before the first answer, and for a string with no value then. */
  readonly strings?: readonly StringPower[];
  /** The day is still read, or the clear sky computed, for this instant. */
  readonly computing?: true;
}

/** A plant-local day and time, and the instant and the sun they name. */
interface Moment extends Wall {
  /** Seconds since 1970, UTC. */
  readonly unix: number;
  readonly sun: Sun;
}

/** The slider as the view shows it. */
export type TimeShown = Moment & Told;

/** What the time slider is given of the editor. */
export interface Timing {
  readonly engine: Pick<Engine, "sun">;
  /** None for a viewer. */
  readonly place?: Place | undefined;
  /** The plant's IANA zone; UTC where none is given. */
  readonly zone?: string | undefined;
  readonly production?: Production | undefined;
  /** The page's results, which run the clear sky; none where the host runs none. */
  readonly results?: Pick<Results, "at" | "state"> | undefined;
  /** Milliseconds since 1970. */
  readonly now: () => number;
  /** Whether the filter in force keeps time. */
  readonly picks: { readonly filter: Pick<Filter, "time"> };
  /** A day was read: what shows changed. */
  readonly changed: () => void;
}

/** What the slider asks: a day and a time picked, Tag or Jahr played, or the play stopped. */
export type TimeAsked = Wall | { readonly play: "day" | "year" } | { readonly stop: true };

const QUARTER = 15;

export class Time {
  readonly #reach: Timing;
  readonly #days: Days;
  #wall: Wall | undefined;
  #moment: Moment | undefined;
  #told: { readonly key: readonly unknown[]; readonly told: Told } | undefined;
  #shown: TimeShown | undefined;
  /** The clear instant last asked, and the results' instant answer then. */
  #asked: { readonly unix: number; readonly before: unknown } | undefined;

  constructor(reach: Timing) {
    this.#reach = reach;
    this.#days = new Days(reach.production, reach.changed);
  }

  /** The slider where the filter in force keeps time and the plant has a place; else none. */
  get shown(): TimeShown | undefined {
    const { place, picks } = this.#reach;

    if (place === undefined || picks.filter.time !== true) return undefined;

    const wall = (this.#wall ??= this.#started());

    if (this.#moment?.day !== wall.day || this.#moment.minutes !== wall.minutes)
      this.#moment = this.#made(place, wall);

    const moment = this.#moment;
    const told = this.#tell(place, moment);

    if (this.#shown === undefined || !this.#same(moment, told))
      this.#shown = { ...moment, ...told };

    return this.#shown;
  }

  ask(asked: TimeAsked): void {
    if ("day" in asked) this.#wall = { day: asked.day, minutes: asked.minutes };
  }

  /** A frame the host draws: the play moves on to the clock's now. */
  tick(): void {}

  /** Any input stops the play. */
  stop(): void {}

  /** The plant's now, to the quarter hour below. */
  #started(): Wall {
    const { day, minutes } = wallOf(this.#zone, this.#reach.now());

    return { day, minutes: minutes - (minutes % QUARTER) };
  }

  #made({ latitude, longitude }: Place, wall: Wall): Moment {
    const unix = instantOf(this.#zone, wall) / 1000;

    return { ...wall, unix, sun: this.#reach.engine.sun({ latitude, longitude, unix }) };
  }

  /** The strings' production at `moment`: the host's for a day it stores, else the clear sky. */
  #tell(place: Place, { day, unix }: Moment): Told {
    const source = sourceOf(day, wallOf(this.#zone, this.#reach.now()).day);

    if (source !== "clear") {
      const read = this.#days.of(day, source);

      if ("reading" in read) return this.#kept([source, read], () => ({ source, computing: true }));

      const { strings } = read;

      if (strings !== undefined)
        return this.#kept([source, strings, unix], () => ({
          source,
          strings: powerAt(strings, unix * 1000),
        }));
    }

    return this.#clear(place, unix);
  }

  /** The clear sky at `unix`, asked of the page's results once for each instant. */
  #clear({ latitude, longitude }: Place, unix: number): Told {
    const { results } = this.#reach;

    if (results === undefined) return this.#kept(["clear"], () => ({ source: "clear" }));

    if (this.#asked?.unix !== unix) {
      this.#asked = { unix, before: results.state.instant };
      results.at({ latitude, longitude, unix, clear: true });
    }

    const { instant } = results.state;
    const before = this.#asked?.before;

    // An answer told since the ask is the ask's: the results answer only the last instant asked.
    if (instant === undefined || instant === before) {
      const last = this.#told?.told.source === "clear" ? this.#told.told.strings : undefined;

      return this.#kept(["clear", unix, last], () => ({
        source: "clear",
        computing: true,
        ...(last !== undefined && { strings: last }),
      }));
    }

    const { answer } = instant;

    return this.#kept(["clear", answer], () =>
      "refused" in answer ? { source: "clear" } : { source: "clear", strings: clearPower(answer) },
    );
  }

  /** What `make` tells, the same object as long as `key` holds the same values. */
  #kept(key: readonly unknown[], make: () => Told): Told {
    const before = this.#told;

    if (before?.key.length === key.length && before.key.every((value, i) => value === key[i]))
      return before.told;

    const told = make();

    this.#told = { key, told };

    return told;
  }

  #same(moment: Moment, told: Told): boolean {
    const shown = this.#shown;

    return (
      shown?.unix === moment.unix &&
      shown.sun === moment.sun &&
      shown.source === told.source &&
      shown.strings === told.strings &&
      shown.computing === told.computing
    );
  }

  get #zone(): string {
    return this.#reach.zone ?? "UTC";
  }
}
