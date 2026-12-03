// The time slider's bar docked on Ertrag (ADR 35 *Time slider*, *Zones*, #1003, #1040): the plant's day in a calendar and
// the time on a slider on one line, Tag and Jahr to play or stop, and where the strings'
// production comes from. The controller's cases are `time.test.ts` and `time-play.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorTimeBar from "../../../../../../packages/builder/src/editor/EditorTimeBar.svelte";
import type { TimeAsked, TimeShown } from "../../../../../../packages/builder/src/editor/time.ts";

/** 12:00 in Berlin on 21 June, measured: docked, as on Ertrag. */
const NOON: TimeShown = {
  day: "2026-06-21",
  minutes: 720,
  unix: Date.UTC(2026, 5, 21, 10) / 1000,
  sun: { zenith: 29, azimuth: 0 },
  source: "measured",
  today: "2026-06-25",
  docked: true,
  lit: true,
};

function rendered(time: TimeShown) {
  const asked: TimeAsked[] = [];

  const shown = render(EditorTimeBar, {
    time,
    ontime: (each: TimeAsked) => {
      asked.push(each);
    },
  });

  return { asked, shown };
}

test("the bar shows the day, the time and where the production comes from; the slider steps by the quarter hour", async () => {
  const { asked, shown } = rendered(NOON);

  await shown;
  await expect
    .element(page.getByRole("slider", { name: "Uhrzeit" }))
    .toHaveAttribute("aria-valuetext", "12:00");
  await expect.element(page.getByText("12:00")).toBeVisible();
  await expect.element(page.getByText("Gemessen")).toBeVisible();
  await expect.element(page.getByRole("button", { name: /Tag/u }).first()).toBeVisible();

  await page.getByRole("slider", { name: "Uhrzeit" }).click();
  await userEvent.keyboard("{ArrowRight}");

  expect(asked.at(-1)).toEqual({ day: "2026-06-21", minutes: 735 });
});

test("the time slider's calendar is a canvas chip: it does not blur the canvas", async () => {
  const { shown } = rendered(NOON);

  await shown;
  await page.getByRole("button", { name: /^Datum:/u }).click();
  await expect.element(page.getByRole("grid")).toBeVisible();

  const calendar = document.querySelector('[data-slot="popover-content"]');

  if (calendar === null) throw new Error("the overlay is not open");

  expect(getComputedStyle(calendar).backdropFilter).toBe("none");
});

test("Tag and Jahr play, and the one playing stops", async () => {
  const { asked, shown } = rendered(NOON);

  await shown;
  await page.getByRole("button", { name: "Tag abspielen" }).click();
  await page.getByRole("button", { name: "Jahr abspielen" }).click();

  expect(asked).toEqual([{ play: "day" }, { play: "year" }]);

  await (await shown).rerender({ time: { ...NOON, playing: "year" } });
  await page.getByRole("button", { name: "Anhalten" }).click();

  expect(asked.at(-1)).toEqual({ stop: true });
});

test("a clear sky being computed says so, and the forecast is named", async () => {
  const { shown } = rendered({ ...NOON, source: "clear", computing: true });

  await shown;
  await expect.element(page.getByText("Klarer Himmel")).toBeVisible();
  await expect.element(page.getByText("wird berechnet …")).toBeVisible();

  await (await shown).rerender({ time: { ...NOON, source: "forecast" } });
  await expect.element(page.getByText("Prognose")).toBeVisible();
});

test("a play's minutes off the quarter hour move the thumb and ask nothing, so the play runs on", async () => {
  const { asked, shown } = rendered({ ...NOON, minutes: 437, playing: "day" });

  await (await shown).rerender({ time: { ...NOON, minutes: 441, playing: "day" } });
  await expect
    .element(page.getByRole("slider", { name: "Uhrzeit" }))
    .toHaveAttribute("aria-valuetext", "07:21");

  expect(asked).toEqual([]);
});
