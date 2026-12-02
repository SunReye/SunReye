// The time slider's bar in the editor (ADR 35 *Zones*, #1003): along the canvas's top where the
// filter keeps time and the plant has a place, clear of the views' button and, on a phone, of the
// map's legend; Tag played from it shows its stop, and a viewer, with no place, has no bar. The
// bar's own cases are `TimeSlider.svelte.test.ts`; nothing here reads the clock's values.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { opened, RUN } from "./roof-map.harness.ts";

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
const views = () => page.getByRole("button", { name: "Ansichten" });
const legend = () => page.getByRole("group", { name: /kWh\/m² im Jahr/u });

/** Whether the boxes of `a` and `b` overlap. */
function overlap(a: Element, b: Element): boolean {
  const [x, y] = [a.getBoundingClientRect(), b.getBoundingClientRect()];

  return x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
}

test("on a desktop the bar stands along the top, clear of the views' button, and Tag plays and stops from it", async () => {
  await page.viewport(1280, 800);
  await opened([TIMED], { timed: { place: PLACE, zone: "Europe/Berlin" } });
  await expect.element(bar()).toBeVisible();

  expect(overlap(bar().element(), views().element())).toBe(false);

  await page.getByRole("button", { name: "Tag abspielen" }).click();
  await page.getByRole("button", { name: "Anhalten" }).click();
  await expect.element(page.getByRole("button", { name: "Tag abspielen" })).toBeVisible();
});

test("on a phone the bar sits under the views' button, clear of it and of the map's legend", async () => {
  await page.viewport(360, 740);
  await opened([TIMED], { timed: { place: PLACE, zone: "Europe/Berlin" }, run: RUN });
  await expect.element(bar()).toBeVisible();
  await expect.element(legend()).toBeVisible();

  expect(overlap(bar().element(), views().element())).toBe(false);
  expect(overlap(bar().element(), legend().element())).toBe(false);
  expect(bar().element().getBoundingClientRect().right).toBeLessThanOrEqual(360);
});

test("a viewer, with no place, has no bar", async () => {
  await opened([TIMED]);
  await expect.element(page.getByRole("toolbar")).toBeVisible();

  expect(bar().query()).toBeNull();
});
