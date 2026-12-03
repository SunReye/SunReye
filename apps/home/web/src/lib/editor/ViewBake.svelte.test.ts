// A read-only view draws the occlusion bake of its scene (ADR 35 Occlusion bake): its surfaces
// take the bake through their atlas, live ambient occlusion is off at every 3D quality and motion
// tier, and a bake of another atlas is not drawn.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js renderers, read in place. */
import { afterEach, expect, test } from "vitest";
import { flushSync } from "svelte";
import { openEngine } from "@sunreye/scene";
import { baked } from "../../../../../../packages/builder/src/editor/bake-after-save.ts";
import { ShownBake } from "../../../../../../packages/builder/src/editor/baked.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { motion } from "../../../../../../packages/builder/src/motion/tier.svelte.ts";
import { encoded } from "../../../../../../packages/builder/src/scene/bake-file.ts";
import { quality } from "../../../../../../packages/builder/src/scene/quality.svelte.ts";
import { done, RECTANGLE_HOUSE, wasm } from "./canvas.harness.ts";

const LEVELS = ["low", "medium", "high", "ultra"] as const;

const renderers: Renderer[] = [];

afterEach(() => {
  for (const renderer of renderers.splice(0)) renderer.dispose();

  quality.choice = "auto";
  motion.setting = "auto";
  motion.lowPower = false;
});

/** The rectangle house drawn on a renderer of its own, as a view draws it. */
function shown(): Renderer {
  const renderer = new Renderer(document.createElement("canvas"));

  renderer.show(done(openEngine(wasm).apply(RECTANGLE_HOUSE)));
  renderers.push(renderer);

  return renderer;
}

/** The bake of what `renderer` draws, as stored: under its own atlas's fingerprint or `told`. */
async function stored(renderer: Renderer, told?: string): Promise<ArrayBuffer> {
  const result = await baked(renderer);

  return (await encoded({ ...result, fingerprint: told ?? result.fingerprint })).slice().buffer;
}

/** Whether the studio draws live occlusion now. */
const occluded = (renderer: Renderer): boolean => renderer.baking().studio.occlusion;

/** Every material the model's surfaces are drawn in. */
const materials = (renderer: Renderer) =>
  [...renderer.baking().model.solids.values()].flatMap(({ material }) =>
    Array.isArray(material) ? material : [material],
  );

test("with its bake the view's surfaces take it, and live occlusion is off at every quality and tier", async () => {
  const renderer = shown();

  quality.choice = "medium";
  flushSync();

  expect(occluded(renderer)).toBe(true);
  expect(await new ShownBake(renderer).show(await stored(renderer))).toBe(true);

  for (const solid of renderer.baking().model.solids.values())
    expect(solid.geometry.hasAttribute("uv1")).toBe(true);

  for (const material of materials(renderer)) expect(material).toHaveProperty("aoMap.channel", 1);

  for (const level of LEVELS)
    for (const tier of ["full", "lite", "still"] as const) {
      quality.choice = level;
      motion.setting = tier === "still" ? "auto" : tier;
      motion.lowPower = tier === "still";
      flushSync();

      expect([level, tier, occluded(renderer)]).toEqual([level, tier, false]);
    }
});

test("without a bake the view draws live occlusion as before: from Mittel up on the full tier alone", () => {
  const renderer = shown();

  for (const level of LEVELS)
    for (const tier of ["full", "lite", "still"] as const) {
      quality.choice = level;
      motion.setting = tier === "still" ? "auto" : tier;
      motion.lowPower = tier === "still";
      flushSync();

      expect([level, tier, occluded(renderer)]).toEqual([
        level,
        tier,
        level !== "low" && tier === "full",
      ]);
    }
});

test("a bake of another atlas is not drawn: live occlusion as before", async () => {
  const renderer = shown();

  quality.choice = "high";
  flushSync();

  expect(await new ShownBake(renderer).show(await stored(renderer, "00".repeat(32)))).toBe(false);
  flushSync();

  expect(occluded(renderer)).toBe(true);

  for (const material of materials(renderer)) expect(material).toHaveProperty("aoMap", null);
});

test("bytes that are no bake are not drawn", async () => {
  const bytes = new TextEncoder().encode("no bake").buffer;

  expect(await new ShownBake(shown()).show(bytes)).toBe(false);
});

test("an old 1024² bake is refused and the view draws live occlusion", async () => {
  const renderer = shown();

  const old = (
    await encoded({ map: new Uint8Array(1024 * 1024).fill(200), fingerprint: "ab".repeat(32) })
  ).slice().buffer;

  quality.choice = "high";
  flushSync();

  expect(await new ShownBake(renderer).show(old)).toBe(false);
  flushSync();

  expect(occluded(renderer)).toBe(true);

  for (const material of materials(renderer)) expect(material).toHaveProperty("aoMap", null);
});

test("a bake taken away gives live occlusion back", async () => {
  const renderer = shown();
  const bake = new ShownBake(renderer);

  quality.choice = "medium";
  await bake.show(await stored(renderer));
  bake.drop();
  flushSync();

  expect(occluded(renderer)).toBe(true);

  for (const material of materials(renderer)) expect(material).toHaveProperty("aoMap", null);
});

test("a bake still being read when the view stops is never drawn", async () => {
  const renderer = shown();
  const bake = new ShownBake(renderer);
  const png = await stored(renderer);

  quality.choice = "medium";

  const showing = bake.show(png);

  bake.stop();

  expect(await showing).toBe(false);
  flushSync();

  expect(occluded(renderer)).toBe(true);

  for (const material of materials(renderer)) expect(material).toHaveProperty("aoMap", null);
});
