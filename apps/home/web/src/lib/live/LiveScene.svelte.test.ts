// The dashboard's 3D scene (#931): the saved house fades in once its first frame is drawn.
import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/canvas";
import { settle } from "../motion/clock.harness.ts";
import { PLANT } from "../api/core.ts";
import { DATASHEET } from "../editor/modules.harness.ts";
import { HOUSE, wiredHouse, type Wired } from "./live-scene.harness.ts";
import type { Live3d } from "./labels.ts";
import LiveScene from "./LiveScene.svelte";

const wasm = await fetchWasm();

beforeEach(() => {
  localStorage.removeItem("sunreye.dashboard.view");
});

afterEach(async () => {
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
});

/** How long the scene's fade takes, read once its first frame is drawn. */
async function fadeOnReady(): Promise<string> {
  const onready = vi.fn<() => void>();

  await render(LiveScene, { wasm, document: HOUSE, onready });

  const figure = page.getByRole("figure", { name: "Live-Ansicht des Hauses" });

  await expect.element(figure).toHaveAttribute("inert");
  await settle(() => onready.mock.calls.length > 0);
  await expect.element(figure).toHaveClass(/shown/u);
  await expect.element(figure).not.toHaveAttribute("inert");

  return getComputedStyle(figure.element()).transitionDuration;
}

test("the scene fades in once its first frame is drawn", async () => {
  expect(await fadeOnReady()).toBe("0.35s");
});

test("under reduced motion the scene shows without a fade", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

  expect(await fadeOnReady()).toBe("0s");
});

/** What the chips are made from: one string of three modules on the wired house's inverter. */
function factsOf(wired: Wired, values: Live3d["values"], name = "Süd"): Omit<Live3d, "objects"> {
  return {
    strings: [
      {
        id: 11,
        name,
        datasheet: DATASHEET,
        device: 1,
        input: 1,
        modules: 3,
        optimized: 0,
        tilt: 35,
        azimuth: 0,
        loss: 2,
      },
    ],
    sceneStrings: { [String(wired.string)]: 11 },
    estimated: { "1": ["pv.string.power[11]"] },
    values,
  };
}

const LIVE = {
  "1": { "pv.string.power[11]": 600, "inverter.power": 580 },
  "8": { "battery.power": -350, "battery.soc": 64 },
  [PLANT]: { "grid.power": -1200, "load.power": 450 },
};

/** The scene drawn, its chips on screen. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a spy.
async function shown(values: Live3d["values"], onselect = vi.fn<(id: string) => void>()) {
  const wired = wiredHouse(wasm);
  const onready = vi.fn<() => void>();

  const rendered = await render(LiveScene, {
    wasm,
    document: wired.document,
    facts: factsOf(wired, values),
    top: 0,
    onselect,
    onready,
  });

  await settle(() => onready.mock.calls.length > 0);

  return { wired, rendered, onselect };
}

test("each string, the inverter, the battery, the grid and the house get a chip from the live values", async () => {
  await shown(LIVE);

  await Promise.all(
    ["Süd", "Wechselrichter", "Batterie", "Netz", "Haus"].map(async (name) => {
      await expect.element(page.getByRole("button", { name: `${name}: Details` })).toBeVisible();
    }),
  );

  // An estimated string's figure carries "≈".
  await expect
    .element(page.getByRole("button", { name: "Süd: Details" }).getByText("≈"))
    .toBeVisible();
});

test("tapping a chip opens its detail sheet", async () => {
  const { onselect } = await shown(LIVE);

  await page.getByRole("button", { name: "Süd: Details" }).click();

  expect(onselect).toHaveBeenCalledWith("string-11");
});

test("a long string name fits on a phone and keeps its place as power changes", async () => {
  await page.viewport(360, 780);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

  const { rendered, wired } = await shown(LIVE);
  const name = "Dach Süd am Wohnhaus und Module an der südlichen Terrassenüberdachung";

  await rendered.rerender({ facts: factsOf(wired, LIVE, name) });

  const chip = page.getByRole("button", { name: `${name}: Details` });
  const label = chip.getByText(name, { exact: true });

  await expect.element(label).toBeVisible();

  expect(label.element().scrollWidth).toBeLessThanOrEqual(label.element().clientWidth);
  const bounds = chip.element().getBoundingClientRect();

  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(360);

  const updated = { ...LIVE, "1": { ...LIVE["1"], "pv.string.power[11]": 1200 } };

  await rendered.rerender({ facts: factsOf(wired, updated, name) });
  await expect.element(chip.getByText("kW", { exact: true })).toBeVisible();

  expect(chip.element().getBoundingClientRect().toJSON()).toEqual(bounds.toJSON());
});

test("a string without a live value has no chip: the scene never mixes a model into a reading", async () => {
  await shown({ [PLANT]: { "grid.power": 0 } });

  await expect.element(page.getByRole("button", { name: "Netz: Details" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Süd: Details" })).not.toBeInTheDocument();
});

test("a chip of an object in the scene hangs on a leader line, the house's on none", async () => {
  await shown(LIVE);
  await expect.element(page.getByRole("button", { name: "Haus: Details" })).toBeVisible();

  // The string, the inverter, the battery and the grid object each have one; the house none.
  const lines = page.getByRole("figure").element().querySelectorAll("svg line");

  expect(lines).toHaveLength(4);
});

test("zoom moves the leader's scene anchor while its chip stays fixed", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await shown(LIVE);

  const chip = page.getByRole("button", { name: "Süd: Details" });

  await expect.element(chip).toBeVisible();

  const figure = page.getByRole("figure").element();
  const canvas = figure.querySelector("canvas")!;
  const leader = figure.querySelector("svg line")!;
  const before = chip.element().getBoundingClientRect();
  const anchor = Number(leader.getAttribute("x1"));

  canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -600, cancelable: true }));
  await expect.poll(() => Math.abs(Number(leader.getAttribute("x1")) - anchor)).toBeGreaterThan(16);

  const after = chip.element().getBoundingClientRect();

  expect([after.x, after.y]).toEqual([before.x, before.y]);
});

test("power and charge readings update without shifting the equipment chips", async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  const { rendered, wired } = await shown(LIVE);
  const battery = page.getByRole("button", { name: "Batterie: Details" });
  const inverter = page.getByRole("button", { name: "Wechselrichter: Details" });

  await expect.element(battery).toBeVisible();
  await expect.element(inverter).toBeVisible();

  const before = inverter.element().getBoundingClientRect();

  await rendered.rerender({
    facts: factsOf(wired, { ...LIVE, "8": { "battery.power": 0, "battery.soc": 100 } }),
  });
  await expect.element(battery.getByText("100", { exact: true })).toBeVisible();

  const after = inverter.element().getBoundingClientRect();

  expect([after.x, after.y]).toEqual([before.x, before.y]);
});

test("current time, place and weather render cleanly without a viewport vignette mask", async () => {
  const wired = wiredHouse(wasm);
  const onready = vi.fn<() => void>();

  await render(LiveScene, {
    wasm,
    document: wired.document,
    facts: factsOf(wired, LIVE),
    place: { latitude: 52.5, longitude: 13.4 },
    now: Date.parse("2026-12-04T06:50:00Z"),
    weather: {
      cloud: 0.9,
      code: 45,
      precipitation: 0,
      snowfall: 0,
      snowDepth: 0,
      visibility: 300,
      wind: 2,
      windDirection: 90,
      celsius: 3,
      humidity: 95,
      ghi: 10,
      clearSkyIndex: null,
      dry: null,
    },
    top: 0,
    onready,
  });

  await settle(() => onready.mock.calls.length > 0);
  await expect.element(page.getByRole("button", { name: "Süd: Details" })).toBeVisible();

  const stage = page.getByRole("figure").element().querySelector(".stage");

  expect(stage).not.toBeNull();
  expect(getComputedStyle(stage!).maskImage).toBe("none");
});
