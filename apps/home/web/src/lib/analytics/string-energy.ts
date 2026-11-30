// What the string comparison reads from the core: each string's energy in a range and each MPPT
// input's learned correction. A string's peak power is its own datasheet's (ADR 34).
import { answerOf, settleRead, type Settled } from "../api/client.ts";
import type { Core, PvString } from "../api/core.ts";
import { bandFigure, periodOf, rollups } from "../history/history.ts";
import { dayOf, fmt } from "../range/calendar.ts";
import type { Place } from "../range/range-data.svelte.ts";
import { hourInstant, t0Of, t1Of, type Range } from "../range/range.ts";
import type { InputCorrection } from "./strings.ts";

/** What the strings comparison reads. */
export type StringsCore = Readonly<Pick<Core, "statistics" | "corrections">>;

/** The layout's strings the comparison reads. */
export type Compared = readonly Readonly<PvString>[];

/** Each string's energy in kWh from the range's start to its end or now, by string id. */
export async function stringEnergy(
  core: Readonly<Pick<Core, "statistics">>,
  strings: Compared,
  place: Place,
  r: Range,
): Promise<Map<number, number>> {
  const from = hourInstant(place.zone, t0Of(r));
  const to = new Date(Math.min(hourInstant(place.zone, t1Of(r)).getTime(), Date.now()));

  const read = async (s: Readonly<PvString>) => {
    const series = `pv.string.power[${s.id}]`;
    const points = from < to ? await rollups(core, s.device, series, periodOf(r), from, to) : [];

    return [s.id, bandFigure(series, points, from.getTime(), to.getTime()).value] as const;
  };

  return new Map(await Promise.all(strings.map((s) => read(s))));
}

/** Each MPPT input's learned correction; a refusal is thrown (`answerOf`). */
export async function inputCorrections(
  core: Readonly<Pick<Core, "corrections">>,
): Promise<readonly InputCorrection[]> {
  return answerOf(await core.corrections()).inputs;
}

/** What every string's ratio needs: the inputs' corrections. */
export type StringFacts = Settled<readonly InputCorrection[]>;

/** The inputs' corrections, settled. */
export function stringFacts(core: Readonly<Pick<Core, "corrections">>): Promise<StringFacts> {
  return settleRead(inputCorrections(core));
}

/** The correction grid's columns: the twelve months. */
export const MONTHS = Array.from({ length: 12 }, (_, i) => {
  const label = fmt("monthShort", dayOf(2025, i, 1)).replace(".", "");

  return { label, tick: true, title: label };
});
