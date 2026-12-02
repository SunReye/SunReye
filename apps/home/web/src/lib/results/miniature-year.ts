// A year in miniature for the results' tests: one noon a month through 2026, thirty days apart, so
// every month has a sample.
import type { Steps } from "@sunreye/scene";

export const MINIATURE_YEAR: Steps = {
  start: Date.UTC(2026, 0, 15, 11) / 1000,
  step: 30 * 86_400,
  ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
  dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
  dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
  temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
};
