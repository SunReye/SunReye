// Smooth sky and weather transitions on the dashboard: eases daylight and weather intensity over
// `SKY_MS` instead of snapping when time, location or weather updates. Pure.
import { easeInOut } from "@sunreye/ui/motion/ease";
import { blend, mix } from "./colour.ts";
import type { Point } from "./geometry.ts";
import type { Daylight } from "./light.ts";
import type { Glass, SceneWeather } from "./weather.ts";

export {
  DRY,
  editedWeather,
  sceneWeather,
  type SceneWeather,
  type Weather,
} from "./scene-weather.ts";

/** How long a sky or weather update eases on the dashboard, in ms. */
export const SKY_MS = 800;

export interface SkyState {
  readonly day: Daylight;
  readonly weather: SceneWeather;
}

export type SkyStep = "none" | "step" | "glide";

function unit(a: Point, b: Point, t: number): Point {
  const x = mix(a[0], b[0], t);
  const y = mix(a[1], b[1], t);
  const z = mix(a[2], b[2], t);
  const length = Math.hypot(x, y, z);

  return length > 1e-6 ? [x / length, y / length, z / length] : b;
}

function mixDay(a: Daylight, b: Daylight, t: number): Daylight {
  return {
    sun: unit(a.sun, b.sun, t),
    toward: unit(a.toward, b.toward, t),
    colour: blend(a.colour, b.colour, t),
    intensity: mix(a.intensity, b.intensity, t),
    environment: mix(a.environment, b.environment, t),
    fill: {
      sky: blend(a.fill.sky, b.fill.sky, t),
      ground: blend(a.fill.ground, b.fill.ground, t),
      intensity: mix(a.fill.intensity, b.fill.intensity, t),
    },
    glow: mix(a.glow, b.glow, t),
    lamps: mix(a.lamps, b.lamps, t),
    clouds: {
      coverage: mix(a.clouds.coverage, b.clouds.coverage, t),
      density: mix(a.clouds.density, b.clouds.density, t),
    },
    haze: mix(a.haze, b.haze, t),
    shadow: mix(a.shadow, b.shadow, t),
    night: t < 0.5 ? a.night : b.night,
    elevation: mix(a.elevation, b.elevation, t),
  };
}

const CLEAR_GLASS: Glass = { rain: 0, snow: 0, frost: 0 };

function mixGlass(a: Glass | null, b: Glass | null, t: number): Glass | null {
  if (a === null && b === null) return null;

  const from = a ?? CLEAR_GLASS;
  const to = b ?? CLEAR_GLASS;
  const rain = mix(from.rain, to.rain, t);
  const snow = mix(from.snow, to.snow, t);
  const frost = mix(from.frost, to.frost, t);

  return Math.max(rain, snow, frost) < 0.005 ? null : { rain, snow, frost };
}

function mixWeather(a: SceneWeather, b: SceneWeather, t: number): SceneWeather {
  return {
    ...b,
    fog: mix(a.fog, b.fog, t),
    wet: mix(a.wet, b.wet, t),
    glass: mixGlass(a.glass, b.glass, t),
  };
}

function sameSky(a: SkyState, b: SkyState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export class SkyGlide {
  #from: SkyState | undefined;
  #to: SkyState | undefined;
  #start = 0;
  #duration = 0;
  #active = false;

  get active(): boolean {
    return this.#active;
  }

  /** Eases toward `target` from `now`, in ms; `instant` steps in one frame. */
  to(target: SkyState, now: number, instant: boolean): SkyStep {
    const current = this.#to === undefined ? undefined : this.at(now);

    if (current !== undefined && sameSky(current, target)) {
      this.#active = false;
      this.#to = target;

      return "none";
    }

    const step = current === undefined || instant;

    this.#from = step ? target : current;
    this.#to = target;
    this.#start = now;
    this.#duration = step ? 0 : SKY_MS;
    this.#active = !step;

    return step ? "step" : "glide";
  }

  /** Current sky and weather state at `now`, in ms. */
  at(now: number): SkyState {
    if (this.#to === undefined || this.#from === undefined) {
      throw new Error("SkyGlide.at called before SkyGlide.to");
    }

    if (!this.#active || this.#duration <= 0 || now - this.#start >= this.#duration) {
      this.#active = false;

      return this.#to;
    }

    const t = easeInOut((now - this.#start) / this.#duration);

    return {
      day: mixDay(this.#from.day, this.#to.day, t),
      weather: mixWeather(this.#from.weather, this.#to.weather, t),
    };
  }
}
