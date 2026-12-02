// The benchmark's fixtures read on the page: a run's weather as far as which samples are lit, and
// an operation the engine checks again.
import type { Operation } from "../../packages/scene/index.js";
import type { Lit } from "../../packages/builder/src/results/months.ts";

const isNumbers = (value: unknown): value is readonly number[] =>
  Array.isArray(value) && value.every((item) => Number.isFinite(item));

/** The weather's columns, as far as which samples are lit. */
function isLit(weather: unknown): weather is Lit {
  return (
    weather instanceof Object &&
    "start" in weather &&
    Number.isFinite(weather.start) &&
    "step" in weather &&
    Number.isFinite(weather.step) &&
    "ghi" in weather &&
    isNumbers(weather.ghi) &&
    "dni" in weather &&
    isNumbers(weather.dni) &&
    "dhi" in weather &&
    isNumbers(weather.dhi)
  );
}

function isRun(run: unknown): run is { readonly weather: Lit } {
  return run instanceof Object && "weather" in run && isLit(run.weather);
}

/** The profile's own fixture as an operation; the engine refuses one of another shape. */
function isOperation(parsed: unknown): parsed is Operation {
  return parsed instanceof Object && "op" in parsed;
}

export function litOf(json: string): Lit {
  const run: unknown = JSON.parse(json);

  if (!isRun(run)) throw new TypeError("a run without its weather");

  return run.weather;
}

export function operationOf(json: string): Operation {
  const parsed: unknown = JSON.parse(json);

  if (!isOperation(parsed)) throw new TypeError("not an operation");

  return parsed;
}
