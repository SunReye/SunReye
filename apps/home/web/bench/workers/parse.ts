// fallow-ignore-file coverage-gaps -- the browser benchmark's page; run by hand with `bun run bench:workers`.
// The benchmark's fixtures read on the page: a run's weather as far as which samples are lit, and
// an operation the engine checks again.
import type { Operation, YearRun } from "../../../../../packages/scene/index.js";
import type { Lit } from "../../../../../packages/builder/src/results/months.ts";

const isNumbers = (value: unknown): value is readonly number[] =>
  Array.isArray(value) && value.every((item) => Number.isFinite(item));

/** The weather's columns, as far as which samples are lit. */
function isLit(weather: unknown): weather is Lit {
  if (!(weather instanceof Object)) return false;

  const fields = new Map(Object.entries(weather));

  return (
    Number.isFinite(fields.get("start")) &&
    Number.isFinite(fields.get("step")) &&
    ["ghi", "dni", "dhi"].every((column) => isNumbers(fields.get(column)))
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

function isYearRun(run: unknown): run is YearRun {
  return (
    isRun(run) &&
    "latitude" in run &&
    Number.isFinite(run.latitude) &&
    "longitude" in run &&
    Number.isFinite(run.longitude)
  );
}

/** A run of the profile's fixtures; the engine checks every field again. */
export function runOf(json: string): YearRun {
  const run: unknown = JSON.parse(json);

  if (!isYearRun(run)) throw new TypeError("not a year's run");

  return run;
}
