// The time slider's bench (#1003): the editor over Berlin at midsummer noon, its plant's zone,
// the host's stored production, and the reckonings a test checks the slider against.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import type { Production } from "../../../../../../packages/builder/src/editor/time.ts";
import type { View } from "../../../../../../packages/builder/src/editor/view.ts";
import { Gate, local } from "../results/local.harness.ts";
import { COMPILED, FakeClock, PAUSE, house, scene, strung } from "../results/results.harness.ts";
import { bench, type Bench } from "./editor.harness.ts";

export const BERLIN = { latitude: 52.52, longitude: 13.38 };
export const ZONE = "Europe/Berlin";

/** 12:00 in Berlin on 2026-06-21, summer time. */
export const MIDSUMMER = Date.UTC(2026, 5, 21, 10);

/** The editor on the results harness's house over Berlin, its clock at `at`. */
export const located = (at = MIDSUMMER) => bench(scene(house()), { place: BERLIN, zone: ZONE, at });

/** 10:00 in Berlin on `day`, summer time, in ms. */
export const ten = (day: number) => Date.UTC(2026, 5, day, 8);

/** What the host stores of string 18: measured on 20 June, forecast on 22 June, at 10:00. */
const STORED = new Map([
  ["2026-06-20 measured", { at: ten(20), watts: 900 }],
  ["2026-06-22 forecast", { at: ten(22), watts: 700 }],
]);

/** A host that stores `STORED`, noting each read. */
export function stored() {
  const read: string[] = [];

  const production: Production = (day, kind) => {
    read.push(`${day} ${kind}`);

    const kept = STORED.get(`${day} ${kind}`);

    return Promise.resolve(
      kept && [
        {
          id: 18,
          estimated: kind === "measured",
          points: [{ from: kept.at, to: kept.at + 900_000, watts: kept.watts }],
        },
      ],
    );
  };

  return { production, read };
}

/** The editor on the strung house over Berlin at midsummer noon, its results on Workers on the
 * test's thread, and the host's stored production. */
export function strungBench(production?: Production): Bench & { readonly clock: FakeClock } {
  const clock = new FakeClock();

  const benched = bench(scene(strung()), {
    place: BERLIN,
    zone: ZONE,
    at: MIDSUMMER,
    ...(production !== undefined && { production }),
    results: { module: COMPILED, workers: 1, spawn: local(new Gate()), clock, pause: PAUSE },
  });

  benched.idle();

  return { ...benched, clock };
}

/** The view the editor next publishes that `holds`. */
export function viewed(editor: Bench["editor"], holds: (view: View) => boolean): Promise<View> {
  if (holds(editor.view)) return Promise.resolve(editor.view);

  const { promise, resolve } = Promise.withResolvers<View>();

  const stop = editor.subscribe((view) => {
    if (!holds(view)) return;

    stop();
    resolve(view);
  });

  return promise;
}

/** The first plant-local minute of `day` the sun stands over the horizon, and the last. */
export function daylight(day: string): readonly [number, number] {
  const engine = house();

  const up = (minutes: number) =>
    engine.sun({
      ...BERLIN,
      unix: (Date.parse(`${day}T00:00Z`) - 2 * 3_600_000) / 1000 + minutes * 60,
    }).zenith < 90;

  const minutes = Array.from({ length: 1440 }, (_, minute) => minute).filter((minute) =>
    up(minute),
  );

  return [minutes[0] ?? 0, minutes.at(-1) ?? 0];
}

/** The sun at `hours` past noon UTC on `day`. */
export const sunOn = (day: string, hours: number) =>
  house().sun({
    ...BERLIN,
    unix: Date.parse(`${day}T${String(hours).padStart(2, "0")}:00Z`) / 1000,
  });
