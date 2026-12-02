// The time slider played (ADR 35 *Time slider*, ADR 37 *Shadows*, #1003): Tag runs the picked day
// from sunrise to sunset, Jahr holds the picked time and steps through the 21st of each month, the
// sun tweened between them. On the still tier neither moves smoothly: Tag steps by the hour and
// Jahr jumps (ADR 21 *Tiers*).
import type { Sun } from "@sunreye/scene";
import type { Wall } from "./zoned.ts";

/** ms Tag takes from sunrise to sunset. */
export const DAY_PLAY = 12_000;

/** ms each of Jahr's steps takes, and the tween of the sun at its start. */
export const YEAR_STEP = 1500;
export const YEAR_TWEEN = 600;

/** ms each step of Tag holds on the still tier. */
export const STILL_STEP = 1000;

const HOUR = 60;
const DAY = 1440;
const MONTHS = 11;

export type Tier = "full" | "lite" | "still";

/** Tag from minute `rise` to `set`, or Jahr through `days` at `minutes`, begun at `from`. */
export type Play =
  | {
      readonly kind: "day";
      readonly from: number;
      readonly day: string;
      readonly rise: number;
      readonly set: number;
    }
  | {
      readonly kind: "year";
      readonly from: number;
      readonly days: readonly string[];
      readonly minutes: number;
    };

/** Where a play stands: the wall clock, the sun while it is tweened, and whether it has ended. */
export interface Played {
  readonly wall: Wall;
  /** From the step before's sun to this one's, `t` of the way. */
  readonly tween?: { readonly t: number };
  readonly done: boolean;
}

/** The first and last minute of `day` the sun is up, by `up`; none where it never rises. */
export function daylightOf(
  up: (minutes: number) => boolean,
): readonly [number, number] | undefined {
  const minutes = Array.from({ length: DAY / 5 }, (_, i) => i * 5).filter((minute) => up(minute));
  const [first, last] = [minutes[0], minutes.at(-1)];

  if (first === undefined || last === undefined) return undefined;

  // Each edge to the minute: the five minutes before the first sampled up, after the last.
  const rise = Array.from({ length: 5 }, (_, i) => first - 4 + i).find((m) => m >= 0 && up(m));
  const set = Array.from({ length: 5 }, (_, i) => last + 4 - i).find((m) => m < DAY && up(m));

  return [rise ?? first, set ?? last];
}

/** The 21st of each month after `day`'s, eleven of them: with the month played, every month's. */
export function yearDays(day: string): readonly string[] {
  const [year = 0, month = 1] = day.split("-").map(Number);

  return Array.from({ length: MONTHS }, (_, i) => {
    const at = new Date(Date.UTC(year, month + i, 21));

    return at.toISOString().slice(0, 10);
  });
}

/** Where `play` stands at `now` on `tier`. */
export function playedAt(play: Play, now: number, tier: Tier): Played {
  const elapsed = Math.max(0, now - play.from);

  return play.kind === "day" ? dayAt(play, elapsed, tier) : yearAt(play, elapsed, tier);
}

function dayAt(
  { day, rise, set }: Extract<Play, { kind: "day" }>,
  elapsed: number,
  tier: Tier,
): Played {
  if (tier === "still") {
    const first = Math.ceil(rise / HOUR) * HOUR;
    const minutes = Math.min(first + Math.floor(elapsed / STILL_STEP) * HOUR, set);

    return { wall: { day, minutes }, done: minutes >= set };
  }

  const t = Math.min(elapsed / DAY_PLAY, 1);

  return { wall: { day, minutes: Math.round(rise + (set - rise) * t) }, done: t >= 1 };
}

function yearAt(
  { days, minutes }: Extract<Play, { kind: "year" }>,
  elapsed: number,
  tier: Tier,
): Played {
  const step = Math.min(Math.floor(elapsed / YEAR_STEP), days.length - 1);
  const day = days[step] ?? "";
  const into = elapsed - step * YEAR_STEP;
  const done = elapsed >= days.length * YEAR_STEP - (YEAR_STEP - YEAR_TWEEN);
  const tweened = tier !== "still" && into < YEAR_TWEEN && !done;

  return { wall: { day, minutes }, ...(tweened && { tween: { t: into / YEAR_TWEEN } }), done };
}

/** The sun `t` of the way from `from` to `to`. */
export const tweenSun = (from: Sun, to: Sun, t: number): Sun => ({
  zenith: from.zenith + (to.zenith - from.zenith) * t,
  azimuth: from.azimuth + (to.azimuth - from.azimuth) * t,
});
