import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { connect, type Transport } from "../api/core.ts";
import { press } from "../editor/pointer.harness.ts";
import { layout } from "../live/live-scene.harness.ts";
import Hero from "./Hero.svelte";
import { settle } from "../motion/clock.harness.ts";

/** How the engine's artifact loads: at once, never, or not at all. */
let types: "answer" | "hold" | "fail" = "answer";
let held = Promise.withResolvers<void>();

/** Whether the scene has asked for the engine: its load, begun in idle time, has started. */
let loading = false;

const pass = globalThis.fetch.bind(globalThis);

/** The page's fetch, the engine's artifact held or failed as the test says. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch's own parameters are mutable.
async function fetched(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!String(input instanceof Request ? input.url : input).includes("pv.wasm")) {
    return pass(input, init);
  }

  loading = true;

  if (types === "fail") throw new TypeError("offline");

  if (types === "hold") await held.promise;

  return pass(input, init);
}

const transport: Transport = {
  base: "http://core.test/",
  // The plant has no devices; the live stream stays silent.
  fetch: (input) =>
    new URL(input.url).pathname.endsWith("/devices")
      ? Promise.resolve(Response.json({ devices: [] }))
      : Promise.withResolvers<Response>().promise,
};

beforeEach(async () => {
  localStorage.clear();
  types = "answer";
  held = Promise.withResolvers();
  loading = false;
  vi.spyOn(globalThis, "fetch").mockImplementation(fetched);
  await page.viewport(1000, 800);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  held.resolve();
});

const hero = () =>
  render(Hero, {
    core: connect(transport),
    layout,
    admin: true,
    live: undefined,
    plant: undefined,
    plantStale: undefined,
    onselect: () => {},
    class: "h-[600px] w-[800px]",
  });

const sceneFigure = () => page.getByRole("figure", { name: "Live-Ansicht des Hauses" });

/** Whether the 2D flow shows: its hub, outside the scene. */
const flowShown = () =>
  page
    .getByRole("button", { name: "Wechselrichter: Details" })
    .elements()
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the DOM's element.
    .map((button) => button.closest("figure"))
    .includes(null);

test("the scene's studio holds the hero while it loads; after a second it says so", async () => {
  types = "hold";
  // The load's own clock: its one-second notice is due when the test says so.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  await hero();
  await settle(() => loading);

  expect(page.getByText("3D-Ansicht lädt …").elements()).toHaveLength(0);
  expect(flowShown()).toBe(false);

  vi.advanceTimersByTime(1500);
  vi.useRealTimers();

  await expect.element(page.getByText("3D-Ansicht lädt …")).toBeVisible();

  held.resolve();

  await settle(() => sceneFigure().query() !== null);
  await expect.element(sceneFigure()).toBeVisible();
  await settle(() => page.getByText("3D-Ansicht lädt …").query() === null);
});

test("a failed load leaves the 2D flow with a retry that loads the scene", async () => {
  types = "fail";

  await hero();

  await settle(() => page.getByText(/^3D-Ansicht nicht geladen/u).query() !== null);
  await expect.element(page.getByText(/^3D-Ansicht nicht geladen/u)).toBeVisible();
  expect(flowShown()).toBe(true);

  types = "answer";
  await page.getByRole("button", { name: "Erneut laden" }).click();

  await settle(() => sceneFigure().query() !== null);
  await expect.element(sceneFigure()).toBeVisible();
  await settle(() => !flowShown());
});

test("the first switch from 2D keeps the flow until the scene fades in over it", async () => {
  localStorage.setItem("sunreye.dashboard", "2d");
  types = "hold";

  await hero();
  // The load's own clock: its one-second notice is due when the test says so.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await page.getByRole("radio", { name: "3D" }).click();
  await settle(() => loading);
  vi.advanceTimersByTime(1500);
  await Promise.resolve();

  expect(flowShown()).toBe(true);
  expect(page.getByText("3D-Ansicht lädt …").elements()).toHaveLength(0);

  vi.useRealTimers();
  held.resolve();

  await settle(() => sceneFigure().query() !== null);
  await expect.element(sceneFigure()).toBeVisible();
  await settle(() => !flowShown());
});

/** Where each browser keeps the view it orbited to. */
const KEPT = "sunreye.dashboard.view";

/** One finger down the canvas's middle, upwards: a scroll of the page, or an orbit. */
async function swipe(): Promise<void> {
  const { left, top, width, height } = page
    .getByLabelText("3D-Szene des Hauses")
    .element()
    .getBoundingClientRect();

  const x = left + width / 2;
  const from = top + height * 0.7;

  await press(
    "touch",
    Array.from({ length: 9 }, (_, step) => [x, from - step * 30]),
  );
}

test("the camera is locked: one finger is the page's, until the lock is opened", async () => {
  await hero();
  await settle(() => sceneFigure().query() !== null);
  await expect.element(sceneFigure()).toBeVisible();
  await settle(() => getComputedStyle(sceneFigure().element()).opacity === "1");

  const canvas = page.getByLabelText("3D-Szene des Hauses").element();

  // Locked, the browser scrolls the page by a vertical finger, and the camera does not follow it.
  expect(getComputedStyle(canvas).touchAction).toBe("pan-y");
  await swipe();
  expect(localStorage.getItem(KEPT)).toBeNull();

  await page.getByRole("button", { name: "Kamera bewegen" }).click();
  await settle(() => getComputedStyle(canvas).touchAction === "none");
  await swipe();

  // The orbit ends with the finger and keeps the view it reached.
  await settle(() => localStorage.getItem(KEPT) !== null);
});

test("switching from 3D to 2D shows the 2D flow immediately and dissolves the 3D scene out", async () => {
  await hero();
  await settle(() => sceneFigure().query() !== null);
  await expect.element(sceneFigure()).toBeVisible();
  await settle(() => getComputedStyle(sceneFigure().element()).opacity === "1");

  await page.getByRole("radio", { name: "2D" }).click();

  // The 2D flow is immediately present underneath while the 3D layer fades out and then unmounts.
  expect(flowShown()).toBe(true);
  await settle(() => sceneFigure().query() === null);
  expect(flowShown()).toBe(true);
});
