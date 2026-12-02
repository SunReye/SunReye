/// <reference types="bun" />
// How a year's months are shared out over Web Workers (ADR 37, #999): each Worker keeps the
// same months from run to run, so it keeps their years, and the heaviest months go first, each
// to the Worker with the least to do.
import { expect, test } from "bun:test";
import { workersFor } from "../../../../../../packages/builder/src/entries/results.ts";
import { shares } from "../../../../../../packages/builder/src/results/months.ts";

/** 2026 at the hour: a sample lit from 06:00 to 18:00 UTC in June, 09:00 to 15:00 elsewhere. */
function year() {
  const start = Date.UTC(2026, 0, 1) / 1000;

  const ghi = Array.from({ length: 365 * 24 }, (_, k) => {
    const at = new Date((start + k * 3600) * 1000);
    const [from, to] = at.getUTCMonth() === 5 ? [6, 18] : [9, 15];

    return at.getUTCHours() >= from && at.getUTCHours() < to ? 100 : 0;
  });

  return { start, step: 3600, ghi, dni: ghi.map(() => 0), dhi: ghi.map(() => 0) };
}

test("one Worker runs every month", () => {
  expect(shares(year(), 1)).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]);
});

test("the heaviest month goes first, then each month to the Worker with the fewest lit samples", () => {
  const shared = shares(year(), 4);

  // June has 360 lit hours, a month of 31 days 186: three such go to each other Worker before
  // June's takes December, then February, the lightest, last.
  expect(shared).toEqual([
    [1, 5, 11],
    [0, 3, 6],
    [2, 7, 8],
    [4, 9, 10],
  ]);
  expect(shared.flat().toSorted((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test("no more Workers than months run, and none without a month", () => {
  const shared = shares(year(), 20);

  expect(shared).toHaveLength(12);
  expect(shared.every((months) => months.length === 1)).toBe(true);
});

test("the page takes a Worker for each core but the page's own and the instant's, twelve at most", () => {
  expect([1, 2, 3, 4, 8, 14, 18, 64].map((cores) => workersFor(cores))).toEqual([
    1, 1, 1, 2, 6, 12, 12, 12,
  ]);
});
