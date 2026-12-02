// The irradiance map on the roof in the builder (ADR 37, #1001): a filter that shows it draws the
// results' maps on the roof faces and a legend that reads kWh/m² a year, and under the pointer the
// sample's value and its share of the best spot. Where there is no map the legend says why. The
// results are the page's own, on the app's Workers. Nothing here judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { onCanvas, onDesktop, played } from "./canvas.harness.ts";
import { hold, NOT, opened, roof, RUN, SHOWS } from "./roof-map.harness.ts";
import { press } from "./pointer.harness.ts";

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const legend = () => page.getByRole("group", { name: /kWh\/m² im Jahr/u });

test("the filter that shows the map has a legend once its maps land, one that does not has none", async () => {
  const plain = await opened([NOT], { run: RUN });

  await expect.element(page.getByRole("toolbar")).toBeVisible();
  expect(legend().query()).toBeNull();
  await plain.shown.unmount();

  await opened([SHOWS], { run: RUN });
  await expect.element(legend()).toBeVisible();
});

/** The draws a frame makes of the editor with `extra`: a drag orbits the camera, so frames come. */
async function drawsOf(extra: Parameters<typeof opened>[1]): Promise<number> {
  const { shown, draws } = await opened([SHOWS], extra);

  // Maps, where there are any, are drawn by the time the legend is.
  if (extra?.run !== undefined) await expect.element(legend()).toBeVisible();

  played();
  draws();
  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.55, 0.5), onCanvas(0.6, 0.5)]);
  played();

  const { frames, meshes } = draws();

  await shown.unmount();

  expect(frames).toBeGreaterThan(0);

  return meshes / frames;
}

test("the roof faces' maps are drawn in each frame, one mesh a face", async () => {
  const { maps } = roof();
  const bare = await drawsOf({ withResults: false });
  const mapped = await drawsOf({ run: RUN });

  expect(mapped - bare).toBeGreaterThanOrEqual(maps.faces.length);
});

test("the legend reads kWh/m² a year from 0 to the scene's best sample", async () => {
  const { maps } = roof();
  const samples = maps.faces.flatMap(({ values }) => Array.from(values));
  const best = Math.max(...samples.filter((value) => value >= 0));

  await opened([SHOWS], { run: RUN });
  await expect.poll(() => legend().element().textContent).toContain("Einstrahlung, kWh/m² im Jahr");
  await expect
    .poll(() => legend().element().textContent)
    .toMatch(new RegExp(`0\\s*${Math.round(best).toLocaleString("de-DE")}`, "u"));
});

test("under the pointer the legend reads the sample's value and its share of the best spot", async () => {
  await opened([SHOWS], { run: RUN });
  await expect.element(legend()).toBeVisible();

  const reading = page.getByTestId("map-reading");

  const { left, top, width, height } = page
    .getByLabelText("Gebäude-Editor")
    .element()
    .getBoundingClientRect();

  // Where the opening camera shows the south slope, a point 6 m south, 5 m up the sky.
  const at = pixelOf(OPENING, { width, height }, [5, 5, 6]);

  expect(at).toBeDefined();
  await expect.poll(() => reading.element().textContent).toContain("Zeiger auf das Dach");

  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: left + (at?.[0] ?? 0),
    y: top + (at?.[1] ?? 0),
  });
  await expect
    .poll(() => reading.element().textContent)
    .toMatch(/\d+ kWh\/m² · \d+ % der besten Stelle/u);

  // Off the canvas it reads nothing again.
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: left - 5, y: top - 5 });
  await expect.poll(() => reading.element().textContent).toContain("Zeiger auf das Dach");
});

test("a new run marks the maps stale, and they stay until the new ones land", async () => {
  const { shown } = await opened([SHOWS], { run: RUN });

  await expect.element(legend()).toBeVisible();
  expect(legend().element().textContent).not.toContain("veraltet");

  // A run's change counts as an edit: its answers go stale and the pause re-arms, held here.
  hold(true);
  await shown.rerender({ run: { ...RUN, soiling: 2 } });
  await expect.poll(() => legend().element().textContent).toContain("veraltet");
  await expect.element(legend()).toBeVisible();

  hold(false);
});

test("with no map yet the legend's place says it is being calculated, or why it will not be", async () => {
  const waiting = await opened([SHOWS], {});

  await expect
    .poll(() => page.getByRole("status").element().textContent)
    .toContain("wird berechnet");
  await waiting.shown.unmount();

  const none = await opened([SHOWS], {
    withResults: false,
    mapNote: { kind: "location", href: "/settings/location" },
  });

  await expect
    .element(page.getByRole("link", { name: "Standort festlegen" }))
    .toHaveAttribute("href", "/settings/location");
  await none.shown.unmount();

  await opened([SHOWS], { withResults: false, mapNote: { kind: "pending" } });
  await expect
    .poll(() => page.getByRole("status").element().textContent)
    .toContain("wird berechnet");
});

test("a host that runs no results and has no note draws no legend: a viewer asks for no map", async () => {
  await opened([SHOWS], { withResults: false });
  await expect.element(page.getByRole("toolbar")).toBeVisible();
  expect(legend().query()).toBeNull();
  expect(page.getByRole("status").query()).toBeNull();
});
