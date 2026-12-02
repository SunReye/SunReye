// The time slider's light in the browser (ADR 35 *Light*, #1003): the renderer lights the studio
// from the slider's sun as pv reckons it, its lamps coming on across dusk, and from the fixed
// afternoon with no lamps where the view has no slider. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { sunward } from "../../../../../../packages/builder/src/scene/light.ts";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A renderer, with what it lit the studio from and the lamps it gave the model, as it went. */
function lit() {
  const lights = vi.spyOn(Studio.prototype, "light");
  const lamps = vi.spyOn(Model.prototype, "light");
  const renderer = new Renderer(document.createElement("canvas"));

  renderer.resize({ width: 400, height: 300 });

  return {
    renderer,
    /** Toward the sun of the last light, and the model's last lamps. */
    last: () => ({
      toward: lights.mock.lastCall?.[0].toward,
      lamps: lamps.mock.lastCall?.[0],
    }),
  };
}

test("the slider's sun lights the studio as pv reckons it; at night the lamps are on", () => {
  const { renderer, last } = lit();
  const noon = { zenith: 30, azimuth: 0 };

  renderer.look({ camera: OPENING, time: { sun: noon } });

  expect(last()).toEqual({ toward: sunward(noon), lamps: 0 });

  renderer.look({ camera: OPENING, time: { sun: { zenith: 110, azimuth: 160 } } });

  expect(last().lamps).toBe(1);

  renderer.dispose();
});

test("without a slider the studio keeps the fixed afternoon and the lamps go out", () => {
  const { renderer, last } = lit();

  renderer.look({ camera: OPENING, time: { sun: { zenith: 110, azimuth: 160 } } });
  renderer.look({ camera: OPENING });

  const { toward, lamps } = last();

  expect(lamps).toBe(0);
  // The afternoon sun from the west-south-west, 42° high.
  expect(toward?.[0]).toBeLessThan(0);
  expect(toward?.[1]).toBeLessThan(0);
  expect(toward?.[2]).toBeCloseTo(Math.sin((42 * Math.PI) / 180));

  renderer.dispose();
});
