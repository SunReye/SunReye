// The editor's look in the browser (#930, ADR 35 Look): the renderer's frames are held to the
// browser's frame limit and a change is never lost to it; a parallel camera is drawn by the one
// studio the canvas has. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { motion } from "../../../../../../packages/builder/src/motion/tier.svelte.ts";
import { Composer } from "../../../../../../packages/builder/src/scene/composer.ts";
import { frameLimit } from "../../../../../../packages/builder/src/scene/frame-limit.svelte.ts";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";

afterEach(() => {
  frameLimit.choice = "unlimited";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A display whose frames the test gives, `ms` apart; from here on nothing else gives one. */
function display() {
  const asked = new Map<number, FrameRequestCallback>();
  let id = 0;
  // Later than any frame the page gave before: the display's clock only moves on.
  let now = 1e9;

  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    id += 1;
    asked.set(id, frame);

    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => {
    asked.delete(frame);
  });

  return {
    /** Gives `count` frames, `ms` apart, `each` before every one. */
    run(count: number, ms = 1000 / 60, each: () => void = () => {}): void {
      for (let given = 0; given < count; given++) {
        each();
        now += ms;

        const frames = [...asked.values()];

        asked.clear();

        for (const frame of frames) frame(now);
      }
    },
  };
}

function opened() {
  const renderer = new Renderer(document.createElement("canvas"));
  const draws = vi.spyOn(Composer.prototype, "render");

  renderer.resize({ width: 400, height: 300 });

  return {
    renderer,
    /** The frames drawn since last asked. */
    drew: (): number => {
      const count = draws.mock.calls.length;

      draws.mockClear();

      return count;
    },
  };
}

test("every frame is held to the frame limit, and the last change is always drawn", () => {
  const screen = display();
  const { renderer, drew } = opened();

  renderer.look({ camera: OPENING });
  screen.run(4);
  drew();

  frameLimit.choice = "30";
  screen.run(2);
  drew();

  // A finger turns the camera with every frame of a 60 Hz display, for 20 of them.
  let turn = 0;

  screen.run(20, 1000 / 60, () => {
    turn += 1;
    renderer.look({ camera: { ...OPENING, azimuth: OPENING.azimuth + turn } });
  });

  expect(drew()).toBeGreaterThanOrEqual(9);
  expect(drew()).toBe(0);

  // It lifts between two frames the limit allows: the move still shows.
  renderer.look({ camera: { ...OPENING, azimuth: OPENING.azimuth + turn + 1 } });
  screen.run(2);
  expect(drew()).toBe(1);

  // And then nothing draws.
  screen.run(30);
  expect(drew()).toBe(0);

  renderer.dispose();
});

test("a canvas draws a parallel camera and its perspective one again, each a frame", () => {
  const screen = display();
  const { renderer, drew } = opened();

  renderer.look({ camera: OPENING });
  screen.run(2);
  drew();

  renderer.look({ camera: { ...OPENING, elevation: 90, orthographic: true } });
  screen.run(2);
  expect(drew()).toBe(1);

  renderer.look({ camera: OPENING });
  screen.run(2);
  expect(drew()).toBe(1);

  renderer.dispose();
});

test("the frame watch is held until the first frame is drawn, and not after it", () => {
  const release = vi.fn(() => {});

  vi.spyOn(motion, "hold").mockImplementation(() => release);

  const screen = display();
  const { renderer } = opened();

  renderer.look({ camera: OPENING });
  expect(release).not.toHaveBeenCalled();

  screen.run(2);
  expect(release).toHaveBeenCalled();

  renderer.dispose();
});
