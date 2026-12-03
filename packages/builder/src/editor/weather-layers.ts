// The trial weather as layers (ADR 23 *Builder*, amended 2026-12-02, #1022): the sky, what falls,
// fog and lying snow, each at one fixed strength. A trial is a whole instant's `Weather`, so the
// stored weather and a trial are drawn by one mapping (`sceneWeather`, `daylight`); the stored
// weather reads back as layers for the menu to show. Pure.
import { codeKind, snowLies, type Weather } from "../scene/scene-weather.ts";

export const SKIES = ["clear", "cloudy", "overcast", "thunder"] as const;

export const FALLS = ["none", "rain", "snow"] as const;

export interface Layers {
  readonly sky: (typeof SKIES)[number];
  readonly fall: (typeof FALLS)[number];
  readonly fog: boolean;
  /** Snow lies on the ground and roofs. */
  readonly lying: boolean;
}

/** How closed each sky is, on `Weather`'s `cloud` scale; a thunderstorm closes it by its code. */
const CLOUD = { clear: 0, cloudy: 0.75, overcast: 1, thunder: 1 } as const;

/** The cloud from which a stored sky reads as cloudy and as overcast: the dashboard's sky word
 * (Home's `weather/sky.ts`), its fair sky counted as clear. */
const CLOUDY = 0.65;
const OVERCAST = 0.85;

/** The codes 0 to 3: clear, mainly clear, partly cloudy, overcast. */
const BY_CODE = ["clear", "clear", "cloudy", "overcast"] as const;

/** The fixed strengths: a steady rain, a steady snowfall, snow that lies, thick fog. */
const RAIN = 4;
const SNOWFALL = 1.5;
const DEPTH = 0.1;
const FOG_METRES = 300;

/** A thunderstorm's code (95, slight or moderate). */
const THUNDER = 95;

/** The fog a stored instant reads as: by definition a kilometre of visibility at most. */
const FOG_READS = 1000;

/** An instant of nothing but `layers`: windless, with neither frost nor a measured sky. */
export function trialOf({ sky, fall, fog, lying }: Layers): Weather {
  const falls = fall !== "none";

  return {
    cloud: CLOUD[sky],
    code: sky === "thunder" ? THUNDER : null,
    precipitation: fall === "rain" ? RAIN : 0,
    snowfall: fall === "snow" ? SNOWFALL : 0,
    snowDepth: lying ? DEPTH : 0,
    visibility: fog ? FOG_METRES : null,
    wind: null,
    windDirection: null,
    celsius: null,
    humidity: null,
    ghi: null,
    clearSkyIndex: null,
    dry: falls ? 0 : null,
  };
}

function skyOf({ code, cloud }: Weather): Layers["sky"] {
  if (codeKind(code) === "thunder") return "thunder";

  if (cloud === null) return BY_CODE[code ?? 0] ?? "clear";

  if (cloud >= OVERCAST) return "overcast";

  return cloud >= CLOUDY ? "cloudy" : "clear";
}

function fallOf({ snowfall, precipitation }: Weather): Layers["fall"] {
  if ((snowfall ?? 0) > 0) return "snow";

  return (precipitation ?? 0) > 0 ? "rain" : "none";
}

/** The layers `weather` shows as. */
export function layersOf(weather: Weather): Layers {
  const { code, visibility, snowDepth } = weather;

  return {
    sky: skyOf(weather),
    fall: fallOf(weather),
    fog: codeKind(code) === "fog" || (visibility ?? Infinity) <= FOG_READS,
    lying: snowLies(snowDepth),
  };
}

/** `layers` with one changed: Schnee brings lying snow with it. */
export function withLayer(layers: Layers, change: Partial<Layers>): Layers {
  return { ...layers, ...change, ...(change.fall === "snow" && { lying: true }) };
}
