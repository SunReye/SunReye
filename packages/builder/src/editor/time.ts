// The time slider (ADR 35 *Time slider*, *The sun*, #1003, #1021): a plant-local day and time that
// move the sun as pv reckons it on every level where the host knows where the plant stands; where
// the filter in force keeps time it is docked and tells each string's production for that instant.
// A viewer is handed no place, so for one the sun stays put and no clear sky runs. Nothing here
// changes the scene.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the page's results change in place. */
import type { Engine, Sun } from "@sunreye/scene";
import type { Results } from "../results/service.ts";
import type { Filter } from "./filter.ts";
import { daylightOf, playedAt, tweenSun, yearDays, type Play, type Tier } from "./play.ts";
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

export { Weathering, type StoredWeather, type WeatherShown } from "./weathering.ts";

export { DAY_PLAY, STILL_STEP, YEAR_STEP, YEAR_TWEEN, type Tier } from "./play.ts";

/** Where the plant stands, the admin's (ADR 9). */
export interface Place {
  readonly latitude: number;
  readonly longitude: number;
}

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
  };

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
  /** The motion tier (ADR 21); full where none is given. */
  readonly motion?: (() => Tier) | undefined;
}

/** What the slider asks: a day and a time picked, Tag or Jahr played, or the play stopped. */
export type TimeAsked = Wall | { readonly play: "day" | "year" } | { readonly stop: true };

const QUARTER = 15;

/** What a shown slider differs by: anything else follows from these. */
const SHOWN = [
  "unix",
  "sun",
  "source",
  "strings",
  "computing",
  "playing",
  "today",
  "docked",
] as const;

export class Time {
  readonly #reach: Timing;
  readonly #days: Days;
  #wall: Wall | undefined;
  #moment: Moment | undefined;
  #told: { readonly key: readonly unknown[]; readonly told: Told } | undefined;
  #shown: TimeShown | undefined;
  /** The clear instant last asked, and the results' instant answer then. */
  #asked: { readonly unix: number; readonly before: unknown } | undefined;
  #play: Play | undefined;
  /** While Jahr tweens: the step before's sun, and how far the sun has come from it. */
  #tween: { readonly from: Sun; readonly t: number } | undefined;

  constructor(reach: Timing) {
    this.#reach = reach;
    this.#days = new Days(reach.production, reach.changed);
  }

  /** The slider where the plant has a place, docked where the filter keeps time; else none. */
  get shown(): TimeShown | undefined {
    const { place, picks } = this.#reach;

    if (place === undefined) return undefined;

    const moment = this.#momentOf(place);
    const today = wallOf(this.#zone, this.#reach.now()).day;
    const playing = this.#play?.kind;
    const docked = picks.filter.time === true;

    const next: TimeShown = {
      ...moment,
      ...(docked && this.#tell(place, moment, today)),
      today,
      docked,
      ...(playing !== undefined && { playing }),
    };

    if (!this.#same(next)) this.#shown = next;

    return this.#shown;
  }

  /** The wall clock's moment, its sun tweened while Jahr steps. */
  #momentOf(place: Place): Moment {
    const wall = (this.#wall ??= this.#started());

    if (this.#moment?.day !== wall.day || this.#moment.minutes !== wall.minutes)
      this.#moment = this.#made(place, wall);

    const tween = this.#tween;

    if (tween === undefined) return this.#moment;

    return { ...this.#moment, sun: tweenSun(tween.from, this.#moment.sun, tween.t) };
  }

  ask(asked: TimeAsked): void {
    const { place } = this.#reach;

    this.stop();

    if (place === undefined || "stop" in asked) return;

    if ("day" in asked) this.#wall = { day: asked.day, minutes: asked.minutes };
    else this.#start(place, asked.play);
  }

  /** A frame the host draws: the play moves on to the clock's now. */
  tick(): void {
    const play = this.#play;

    if (play === undefined || this.#wall === undefined) return;

    const played = playedAt(play, this.#reach.now(), this.#reach.motion?.() ?? "full");
    const from = this.#tweenedFrom(this.#wall, played.wall.day);

    this.#wall = played.wall;
    this.#tween = played.tween && from && { from, t: played.tween.t };

    if (played.done) this.stop();
  }

  /** On a new day of Jahr's the sun is tweened from the day before's; else from where it was. */
  #tweenedFrom(was: Wall, day: string): Sun | undefined {
    const { place } = this.#reach;

    if (place === undefined || day === was.day) return this.#tween?.from;

    return this.#made(place, was).sun;
  }

  /** Any input stops the play where it stands. */
  stop(): void {
    this.#play = undefined;
    this.#tween = undefined;
  }

  #start(place: Place, kind: Play["kind"]): void {
    const wall = (this.#wall ??= this.#started());
    const from = this.#reach.now();

    if (kind === "year") {
      this.#play = { kind, from, days: yearDays(wall.day), minutes: wall.minutes };
    } else {
      const up = (minutes: number) => this.#made(place, { day: wall.day, minutes }).sun.zenith < 90;
      const daylight = daylightOf(up);

      this.#play = daylight && { kind, from, day: wall.day, rise: daylight[0], set: daylight[1] };
    }

    this.tick();
  }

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
  #tell(place: Place, { day, unix }: Moment, today: string): Told {
    const source = sourceOf(day, today);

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

  /** Whether `next` shows what is shown already, so the view keeps its object. */
  #same(next: TimeShown): boolean {
    const shown = this.#shown;

    return shown !== undefined && SHOWN.every((key) => shown[key] === next[key]);
  }

  get #zone(): string {
    return this.#reach.zone ?? "UTC";
  }
}
