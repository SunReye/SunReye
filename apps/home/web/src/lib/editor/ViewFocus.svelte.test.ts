import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import { SceneView } from "@sunreye/builder";
import { fetchWasm } from "@sunreye/builder/editor";
import { focusEffects } from "../../../../../../packages/builder/src/scene/focus-effects.svelte.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { surroundedHouse } from "../live/live-scene.harness.ts";
import { settle } from "../motion/clock.harness.ts";

const wasm = await fetchWasm();
const KEPT = "sunreye.test.focus-view";

afterEach(() => {
  vi.restoreAllMocks();
});

/** Reads the middle of the finished canvas before the browser discards its drawing buffer. */
function centrePixels(): number[][] {
  const frames: number[][] = [];
  // oxlint-disable-next-line typescript/unbound-method -- invoked with the real studio below.
  const draw = Studio.prototype.render;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the renderer draws in place.
  vi.spyOn(Studio.prototype, "render").mockImplementation(function (this: Studio) {
    draw.call(this);

    const gl = this.renderer.getContext();
    const pixels = new Uint8Array(64 * 64 * 4);

    gl.readPixels(
      gl.drawingBufferWidth / 2 - 32,
      gl.drawingBufferHeight / 2 - 32,
      64,
      64,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    );
    frames.push(Array.from(pixels));
  });

  return frames;
}

test("depth of field keeps the plant sharp with distant objects in the scene", async () => {
  const frames = centrePixels();
  const ready = vi.fn<() => void>();

  await render(SceneView, {
    wasm,
    document: surroundedHouse(wasm, [-90, -90]),
    kept: KEPT,
    onready: ready,
  });
  await settle(() => ready.mock.calls.length > 0);

  const before = frames.at(-1)!;
  const count = frames.length;

  try {
    focusEffects.set("depthOfField", true);
    await settle(() => frames.length > count);

    const after = frames.at(-1)!;
    const change = before.reduce((sum, pixel, i) => sum + Math.abs(pixel - after[i]!), 0);

    expect(change / before.length).toBeLessThan(1);
  } finally {
    focusEffects.set("depthOfField", false);
  }
});
