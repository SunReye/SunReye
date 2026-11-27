// Shared by the editor's component tests: what its canvas drew, counted on WebGL's own calls, and
// where a pointer lands on it.
import { vi } from "vitest";
import { page } from "vitest/browser";
import { playFrame } from "../motion/clock.harness.ts";

/** The frames drawn and the meshes they drew since it was last asked: three.js clears once for
 * each frame and makes one indexed draw for each of the engine's meshes. */
export function watched(): () => { frames: number; meshes: number } {
  const clears = vi.spyOn(WebGL2RenderingContext.prototype, "clear");
  const draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawElements");

  return () => {
    const seen = { frames: clears.mock.calls.length, meshes: draws.mock.calls.length };

    clears.mockClear();
    draws.mockClear();

    return seen;
  };
}

/** The frame a change asked for, and five more for a draw nothing asked for to show itself. */
export function played(): void {
  for (let i = 0; i < 6; i++) playFrame();
}

/** A point of the editor's canvas in page pixels, by its share of the canvas's width and height. */
export function onCanvas(across: number, down: number): [number, number] {
  const { left, top, width, height } = page
    .getByLabelText("Gebäude-Editor")
    .element()
    .getBoundingClientRect();

  return [left + across * width, top + down * height];
}
