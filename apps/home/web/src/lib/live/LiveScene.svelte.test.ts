// The dashboard's 3D scene (#931): the saved house fades in once its first frame is drawn.
import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/canvas";
import { settle } from "../motion/clock.harness.ts";
import { HOUSE } from "./live-scene.harness.ts";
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
