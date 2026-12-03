// The bake ask on a phone width with touch (ADR 35 *Who bakes*, #1052): opens a bottom drawer,
// matching the editor's other responsive sheets. Emulates touch, so it runs in its own tab
// (touch-tests.ts).
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, type Store } from "@sunreye/builder/editor";
import { gpuOf, inSoftware } from "../../../../../../packages/builder/src/scene/quality.ts";
import { settle } from "../motion/clock.harness.ts";
import { stored, wasm } from "./canvas.harness.ts";

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

afterEach(async () => {
  await page.viewport(414, 896);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

function software(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");

  return gl === null || inSoftware(gpuOf(gl));
}

function baking(): Store {
  return {
    save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
    bakes: {
      has: () => Promise.resolve(false),
      put: () => Promise.resolve(),
    },
  };
}

test("on touch at a phone width the bake ask opens as a drawer", async () => {
  if (software()) return;

  await page.viewport(390, 844);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });

  await render(Editor, {
    wasm,
    store: baking(),
    filters: FILTERS,
    document: stored(),
    refusal: (code: string) => code,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);

  await userEvent.keyboard("{Control>}s{/Control}");

  const sheet = page.getByRole("dialog", { name: "Szene backen?" });

  await expect.element(sheet).toBeVisible();
  await expect.element(sheet).toHaveAttribute("data-slot", "drawer-content");
});
