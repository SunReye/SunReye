// The builder's weather (ADR 23 *Builder*, amended 2026-12-02, #1022): the stored weather of the
// time slider's instant, read from the host once for each plant day, or a trial put together from
// layers in its place. The page holds the trial: nothing saves it and no step takes it. Without
// the plant's place there is no instant, and the stored weather is clear and dry.
import type { Weather } from "../scene/scene-weather.ts";
import { layersOf, trialOf, withLayer, type Layers } from "./weather-layers.ts";
import { dayAfter, instantOf } from "./zoned.ts";

/** The host's stored weather from `from` to before `to`, ms since 1970: the weather at an instant
 * in that span (ADR 23 *The sky*). */
export type StoredWeather = (from: number, to: number) => Promise<(at: number) => Weather>;

/** Gespeichert switched on, or one layer changed, which switches it off. */
export type WeatherAsked = { readonly stored: true } | Partial<Layers>;

/** The weather as the view shows it. */
export interface WeatherShown {
  /** The stored weather stands, not a trial. */
  readonly stored: boolean;
  /** The stored weather of the instant is known: read, or nothing to read. */
  readonly read: boolean;
  readonly layers: Layers;
  /** The instant's whole weather, light included. */
  readonly weather: Weather;
}

/** The slider's instant: its plant day, and seconds since 1970. */
export interface Instant {
  readonly day: string;
  readonly unix: number;
}

const CLEAR = trialOf({ sky: "clear", fall: "none", fog: false, lying: false });

/** A day is read from an hour before its midnight: the ground still wet from then. */
const BEFORE = 3_600_000;

export class Weathering {
  readonly #stored: StoredWeather | undefined;
  readonly #zone: string;
  readonly #changed: () => void;
  /** Each plant day read, or being read. */
  readonly #days = new Map<string, { readonly at?: (at: number) => Weather }>();
  #trial: Layers | undefined;
  /** The stored weather last shown: what a first change starts from. */
  #last: Weather = CLEAR;
  #shown: WeatherShown | undefined;

  constructor(reach: {
    readonly weather?: StoredWeather | undefined;
    readonly zone?: string | undefined;
    readonly changed: () => void;
  }) {
    this.#stored = reach.weather;
    this.#zone = reach.zone ?? "UTC";
    this.#changed = reach.changed;
  }

  /** The weather at `instant`, the time slider's; none without the plant's place. */
  shown(instant: Instant | undefined): WeatherShown {
    const at = instant === undefined ? undefined : this.#storedAt(instant);
    const stored = at ?? CLEAR;

    this.#last = stored;

    const trial = this.#trial;
    const weather = trial === undefined ? stored : trialOf(trial);

    const next = {
      stored: trial === undefined,
      read: instant === undefined || this.#stored === undefined || at !== undefined,
      layers: trial ?? layersOf(stored),
      weather,
    };

    if (!this.#same(next)) this.#shown = next;

    return this.#shown ?? next;
  }

  ask(asked: WeatherAsked): void {
    this.#trial =
      "stored" in asked ? undefined : withLayer(this.#trial ?? layersOf(this.#last), asked);
  }

  /** The stored weather at `instant`; none while its day is read. */
  #storedAt({ day, unix }: Instant): Weather | undefined {
    const stored = this.#stored;

    if (stored === undefined) return CLEAR;

    const read = this.#days.get(day);

    if (read === undefined) this.#read(stored, day);

    return read?.at?.(unix * 1000);
  }

  #read(stored: StoredWeather, day: string): void {
    const from = instantOf(this.#zone, { day, minutes: 0 }) - BEFORE;
    const to = instantOf(this.#zone, { day: dayAfter(day, 1), minutes: 0 });

    this.#days.set(day, {});
    void stored(from, to)
      // A day that cannot be read is clear and dry, as one nothing stored covers.
      .catch(() => () => CLEAR)
      .then((at) => {
        this.#days.set(day, { at });
        this.#changed();

        return at;
      });
  }

  /** Whether `next` shows what is shown already, so the view keeps its object. */
  #same(next: WeatherShown): boolean {
    const shown = this.#shown;

    return (
      shown !== undefined &&
      shown.stored === next.stored &&
      shown.read === next.read &&
      JSON.stringify([shown.layers, shown.weather]) === JSON.stringify([next.layers, next.weather])
    );
  }
}
