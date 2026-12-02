// The irradiance map on the roof in the builder (ADR 37, #1001): a filter that shows it draws the
// results' maps on the roof faces and a legend that reads kWh/m² a year, and under the pointer the
// sample's value and its share of the best spot. Where there is no map the legend says why. The
// maps are the engine's own, handed over the seam the page's results service fills. Nothing here
// judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the maps' typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { onCanvas, onDesktop, played } from "./canvas.harness.ts";
import { fed, opened, roof, SHOWS, NOT, type Filter, type Maps } from "./roof-map.harness.ts";
import { press } from "./pointer.harness.ts";

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const legend = () => page.getByRole("group", { name: /kWh\/m² im Jahr/u });

/** `maps` handed over the seam once the scene has loaded, as the service's are. */
async function openedWith(
  maps: Maps,
  filters: readonly [Filter, ...Filter[]] = [SHOWS],
  stale = false,
) {
  const { feed, give } = fed();
  const opening = await opened(filters, { maps: feed });

  give(maps, stale);
  played();

  return { ...opening, give };
}

test("the filter that shows the map has a legend, one that does not has none", async () => {
  const { maps } = roof();
  const plain = await openedWith(maps, [NOT]);

  await expect.element(page.getByRole("toolbar")).toBeVisible();
  expect(legend().query()).toBeNull();
  await plain.shown.unmount();

  await openedWith(maps);
  await expect.element(legend()).toBeVisible();
});

/** The draws a frame makes of the editor with `maps` given, if any: a drag orbits the camera, so
 * frames come. */
async function drawsOf(maps?: Maps): Promise<number> {
  const { shown, draws, give } = await openedWith(maps ?? roof().maps, [SHOWS]);

  if (maps === undefined) give({ faces: [] });

  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.55, 0.5), onCanvas(0.6, 0.5)]);
  played();

  const { frames, meshes } = draws();

  await shown.unmount();

  expect(frames).toBeGreaterThan(0);

  return meshes / frames;
}

test("the roof faces' maps are drawn in each frame, one mesh a face", async () => {
  const { maps } = roof();
  const bare = await drawsOf();
  const mapped = await drawsOf(maps);

  expect(mapped - bare).toBeGreaterThanOrEqual(maps.faces.length);
});

test("a map the scene's answer came after is not drawn: its face changed", async () => {
  const { maps } = roof();
  const { feed, hold } = fed();

  // The feed holds an answer already when the document loads, whose answer names every roof face.
  hold(maps);

  const { shown, draws } = await opened([SHOWS], { maps: feed });

  await press("mouse", [onCanvas(0.5, 0.5), onCanvas(0.55, 0.5), onCanvas(0.6, 0.5)]);
  played();

  const { frames, meshes } = draws();

  await shown.unmount();

  expect((await drawsOf(maps)) - meshes / frames).toBeGreaterThanOrEqual(maps.faces.length);
});

test("the legend reads kWh/m² a year from 0 to the scene's best sample", async () => {
  const { maps } = roof();
  const best = Math.max(...maps.faces.flatMap(({ values }) => [...values]).filter((v) => v >= 0));

  await openedWith(maps);
  await expect.poll(() => legend().element().textContent).toContain("Einstrahlung, kWh/m² im Jahr");
  await expect
    .poll(() => legend().element().textContent)
    .toMatch(new RegExp(`0\\s*${Math.round(best).toLocaleString("de-DE")}`, "u"));
});

test("under the pointer the legend reads the sample's value and its share of the best spot", async () => {
  await openedWith(roof().maps);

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

test("an answer gone stale says so, and its maps stay", async () => {
  await openedWith(roof().maps, [SHOWS], true);
  await expect.poll(() => legend().element().textContent).toContain("veraltet");
});

test("with no map yet the legend's place says it is being calculated, or why it will not be", async () => {
  const waiting = await opened([SHOWS], { maps: fed().feed });

  await expect
    .poll(() => page.getByRole("status").element().textContent)
    .toContain("wird berechnet");
  await waiting.shown.unmount();

  const none = await opened([SHOWS], {
    mapNote: { kind: "location", href: "/settings/location" },
  });

  await expect
    .element(page.getByRole("link", { name: "Standort festlegen" }))
    .toHaveAttribute("href", "/settings/location");
  await none.shown.unmount();

  await opened([SHOWS], { mapNote: { kind: "pending" } });
  await expect
    .poll(() => page.getByRole("status").element().textContent)
    .toContain("wird berechnet");
});
