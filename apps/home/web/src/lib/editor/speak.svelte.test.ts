// The builder speaks the language its consumer sets (ADR 25 "Its language"): unset, the one
// Paraglide's local-storage key holds, as Home keeps it; a change shows without a reload.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { SceneView, speak } from "@sunreye/builder";
import { fetchWasm } from "@sunreye/builder/canvas";
import { HOUSE } from "../live/live-scene.harness.ts";

const wasm = await fetchWasm();

afterEach(() => {
  speak(null);
});

test("the consumer's locale names the canvas, and a change renames it without a reload", async () => {
  await render(SceneView, { wasm, document: HOUSE, kept: "sunreye.test.view" });

  await expect.element(page.getByLabelText("3D-Szene des Hauses")).toBeVisible();

  speak("en");
  await expect.element(page.getByLabelText("3D scene of the house")).toBeVisible();

  speak(null);
  await expect.element(page.getByLabelText("3D-Szene des Hauses")).toBeVisible();
});
