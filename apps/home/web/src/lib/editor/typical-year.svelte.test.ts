// The year's run as Home's editor reads it (ADR 37, #1000): followed while it is read, the
// first answer then each later one while the year is made; read no more, it asks nothing.
import { flushSync } from "svelte";
import { expect, test } from "vitest";
import { Followed, type Ertrag } from "./typical-year.ts";

const WEATHER = {
  start: 978_308_100,
  step: 1800,
  ghi: [0, 120],
  dni: [0, 300],
  dhi: [0, 40],
  temperature: [1.5, 1.4],
  wind: [3, null],
};

const YEAR = { latitude: 52.52, longitude: 13.41, weather: WEATHER };

const PENDING: Ertrag = { note: "wird berechnet", pending: true };

/** The waits asked for, each run by hand; and the ones stopped. */
function waits() {
  const queued: (() => void)[] = [];
  let stopped = 0;

  return {
    queued,
    stopped: () => stopped,
    after: (_ms: number, then: () => void) => {
      queued.push(then);

      return () => {
        stopped += 1;
      };
    },
  };
}

test("read, it shows the first answer, then the year once it is made", async () => {
  const wait = waits();
  const year = Promise.withResolvers<typeof YEAR>();
  let shown: Ertrag | undefined;

  const stop = $effect.root(() => {
    const followed = new Followed(
      () => Promise.resolve(PENDING),
      () => year.promise,
      wait.after,
    );

    $effect(() => {
      shown = followed.current;
    });
  });

  flushSync();

  expect(shown).toBeUndefined();

  await Promise.resolve();
  await Promise.resolve();
  flushSync();

  expect(shown).toEqual(PENDING);
  expect(wait.queued).toHaveLength(1);

  wait.queued.shift()?.();
  year.resolve(YEAR);
  await year.promise;
  await Promise.resolve();
  flushSync();

  expect(shown).toEqual({ run: { latitude: 52.52, longitude: 13.41, weather: WEATHER } });

  stop();
});

test("read no more, it stops waiting to ask again", async () => {
  const wait = waits();
  let asked = 0;
  let shown: Ertrag | undefined;

  const stop = $effect.root(() => {
    const followed = new Followed(
      () => Promise.resolve(PENDING),
      () => {
        asked += 1;

        return Promise.resolve({ problem: "typical-year.pending" });
      },
      wait.after,
    );

    $effect(() => {
      shown = followed.current;
    });
  });

  flushSync();
  await Promise.resolve();
  await Promise.resolve();

  expect(shown).toEqual(PENDING);
  expect(wait.queued).toHaveLength(1);

  stop();
  flushSync();

  expect(wait.stopped()).toBe(1);
  expect(asked).toBe(0);
});
