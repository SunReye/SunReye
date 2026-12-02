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
function factsOf(wired: Wired, values: Live3d["values"]): Omit<Live3d, "objects"> {
  return {
    strings: [
      {
        id: 11,
        name: "Süd",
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
