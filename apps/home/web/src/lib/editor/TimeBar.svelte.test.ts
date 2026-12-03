// The time slider's bar in the editor (ADR 35 *The view bar*, *Zones*, #1003, #1020): docked
// above the view bar where the filter keeps time and the plant has a place, clear of it and, on a
// phone, of the map's legend; Tag played from it shows its stop, and a viewer, with no place, has
// no bar. The bar's own cases are `TimeSlider.svelte.test.ts`; nothing here reads the clock's
// values.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { opened, RUN } from "./roof-map.harness.ts";
import { above, middleOf, overlap } from "./canvas.harness.ts";

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

/** Ertrag's: keeps time and draws the map. */
const TIMED = {
  name: "ertrag",
  pickable: ["face"],
  modes: ["select"],
  map: true,
  time: true,
} as const;

const PLACE = { latitude: 52.52, longitude: 13.38 };

const bar = () => page.getByRole("group", { name: "Zeit" });
const views = () => page.getByRole("group", { name: "Ansicht" });
const legend = () => page.getByRole("group", { name: /kWh\/m² im Jahr/u });

test("on a desktop the bar stands docked above the view bar, the legend at the lower right, and Tag plays and stops from it", async () => {
  await page.viewport(1280, 800);
  await opened([TIMED], { timed: { place: PLACE, zone: "Europe/Berlin" }, run: RUN });
  await expect.element(bar()).toBeVisible();
  await expect.element(legend()).toBeVisible();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const key = legend().element().getBoundingClientRect();

  expect(key.left).toBeGreaterThan(middleOf(views().element())[0]);
  expect(canvas.bottom - key.bottom).toBeLessThan(24);
  expect(overlap(legend().element(), views().element())).toBe(false);
  expect(overlap(legend().element(), bar().element())).toBe(false);

  expect(above(bar().element(), views().element())).toBe(true);
  expect(middleOf(bar().element())[0]).toBeCloseTo(middleOf(views().element())[0], -1);
  // No longer along the top.
  expect(bar().element().getBoundingClientRect().top).toBeGreaterThan(400);

  await page.getByRole("button", { name: "Tag abspielen" }).click();
  await page.getByRole("button", { name: "Anhalten" }).click();
  await expect.element(page.getByRole("button", { name: "Tag abspielen" })).toBeVisible();
});

test("on a phone the bar stands above the view bar, clear of it and of the map's legend", async () => {
  await page.viewport(360, 740);
  await opened([TIMED], { timed: { place: PLACE, zone: "Europe/Berlin" }, run: RUN });
  await expect.element(bar()).toBeVisible();
  await expect.element(legend()).toBeVisible();

  expect(above(bar().element(), views().element())).toBe(true);
  expect(overlap(bar().element(), legend().element())).toBe(false);
  expect(bar().element().getBoundingClientRect().right).toBeLessThanOrEqual(360);
});

test("a viewer, with no place, has no bar", async () => {
  await opened([TIMED]);
  await expect.element(page.getByRole("toolbar")).toBeVisible();

  expect(bar().query()).toBeNull();
});
