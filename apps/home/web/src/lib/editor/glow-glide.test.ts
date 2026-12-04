/// <reference types="bun" />
// Module glow easing (ADR 35 *Motion*): tints ease to each tick's values over 400 ms; tiny moves
// step in one frame, no move draws nothing, and instant / still mode steps at once.
import { expect, test } from "bun:test";
import { GLOW_MS, GlowGlide } from "../../../../../../packages/builder/src/editor/glow-glide.ts";

test("first set steps immediately; identical target draws nothing", () => {
  const glide = new GlowGlide();

  const initial = new Map([
    [1, 0.2],
    [2, 0.8],
  ]);

  expect(glide.to(initial, 1000, false)).toBe("step");
  expect(glide.at(1000)).toEqual(initial);
  expect(glide.to(new Map(initial), 1500, false)).toBe("none");
});

test("a visible change eases smoothly over 400 ms and finishes at the target", () => {
  const glide = new GlowGlide();

  glide.to(new Map([[1, 0]]), 0, false);

  expect(glide.to(new Map([[1, 1]]), 100, false)).toBe("glide");
  expect(glide.active).toBe(true);

  const mid = glide.at(100 + GLOW_MS / 2).get(1) ?? -1;

  expect(mid).toBeCloseTo(0.5, 4);
  expect(glide.active).toBe(true);

  const end = glide.at(100 + GLOW_MS).get(1) ?? -1;

  expect(end).toBe(1);
  expect(glide.active).toBe(false);
});

test("a sub-percent move steps in one frame without starting a glide", () => {
  const glide = new GlowGlide();

  glide.to(new Map([[1, 0.5]]), 0, false);

  expect(glide.to(new Map([[1, 0.505]]), 100, false)).toBe("step");
  expect(glide.active).toBe(false);
  expect(glide.at(100).get(1)).toBe(0.505);
});

test("instant mode (still tier / halted stream) steps without easing", () => {
  const glide = new GlowGlide();

  glide.to(new Map([[1, 0]]), 0, false);

  expect(glide.to(new Map([[1, 1]]), 100, true)).toBe("step");
  expect(glide.active).toBe(false);
  expect(glide.at(100).get(1)).toBe(1);
});

test("re-targeting mid-glide starts from the current eased value without jumping", () => {
  const glide = new GlowGlide();

  glide.to(new Map([[1, 0]]), 0, false);
  glide.to(new Map([[1, 1]]), 0, false);

  // Halfway through (value 0.5), reverse toward 0.
  expect(glide.to(new Map([[1, 0]]), GLOW_MS / 2, false)).toBe("glide");
  expect(glide.at(GLOW_MS / 2).get(1)).toBeCloseTo(0.5, 4);
  expect(glide.at(GLOW_MS).get(1)).toBeCloseTo(0.25, 4);
  expect(glide.at(GLOW_MS * 1.5).get(1)).toBe(0);
});
