// The editor's look in the browser (#930, #939, ADR 35 Look): the renderer's frames are held to the
// browser's frame limit and a change is never lost to it; a parallel camera is drawn by the one
// studio the canvas has; a drag's frames make nothing the GPU already holds; Ultra refines the
// picture a drag ends on, and not while it runs. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { fetchWasm } from "@sunreye/builder/editor";
import { motion } from "../../../../../../packages/builder/src/motion/tier.svelte.ts";
import { Composer } from "../../../../../../packages/builder/src/scene/composer.ts";
import { frameLimit } from "../../../../../../packages/builder/src/scene/frame-limit.svelte.ts";
import { quality } from "../../../../../../packages/builder/src/scene/quality.svelte.ts";
import { Studio } from "../../../../../../packages/builder/src/scene/studio.ts";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";

afterEach(() => {
  frameLimit.choice = "unlimited";
  quality.choice = "auto";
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

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** A gable house: moved, each of its meshes keeps its corners, and each run of its trim. */
const SATTELDACH: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 5,
};

test("a drag's frames compile no program and make no buffer for a mesh that keeps its corners", async () => {
  const screen = display();
  const { renderer } = opened();
  const engine = openEngine(await fetchWasm());

  renderer.look({ camera: { target: [5, 0, -4], azimuth: 35, elevation: 35, distance: 30 } });
  renderer.show(done(engine.apply(SATTELDACH)));

  const building = engine.elements().find((element) => element.kind === "building")?.id ?? 0;

  const moved = (step: number): Operation => ({
    op: "move",
    ids: [building],
    offset: [step / 10, 0],
  });

  done(engine.begin(moved(0)));

  // The first preview and its frame: everything a drag draws is made once.
  renderer.show(done(engine.preview(moved(1))));
  screen.run(2);

  const linked = vi.spyOn(WebGL2RenderingContext.prototype, "linkProgram");
  const buffers = vi.spyOn(WebGL2RenderingContext.prototype, "createBuffer");

  for (let step = 2; step < 12; step++) {
    renderer.show(done(engine.preview(moved(step))));
    screen.run(2);
  }

  expect(linked).not.toHaveBeenCalled();
  expect(buffers).not.toHaveBeenCalled();

  engine.commit();
  renderer.dispose();
});

test("Ultra refines the picture a drag ends on in a burst, and nothing while the drag runs", async () => {
  quality.choice = "ultra";

  const screen = display();
  const { renderer } = opened();
  const engine = openEngine(await fetchWasm());
  const refined = vi.spyOn(Studio.prototype, "refine");

  renderer.look({ camera: { target: [5, 0, -4], azimuth: 35, elevation: 35, distance: 30 } });
  renderer.show(done(engine.apply(SATTELDACH)));

  const building = engine.elements().find((element) => element.kind === "building")?.id ?? 0;

  /** The burst's frames, each once the GPU has drawn the last, a frame given per look, until the
   * studio has had its fill; then no more. */
  const burst = async (): Promise<void> => {
    await expect
      .poll(() => {
        screen.run(1);

        // Its last frame answers that none is due.
        return refined.mock.results.at(-1)?.value === false;
      })
      .toBe(true);

    const frames = refined.mock.calls.length;

    screen.run(30);
    expect(frames).toBeGreaterThan(1);
    expect(refined).toHaveBeenCalledTimes(frames);
    refined.mockClear();
  };

  await burst();

  // A drag: its frames are drawn, and none of them is refined, however long it holds still.
  renderer.show(done(engine.begin({ op: "move", ids: [building], offset: [0, 0] })), true);

  for (let step = 1; step < 4; step++) {
    renderer.show(done(engine.preview({ op: "move", ids: [building], offset: [step, 0] })), true);
    screen.run(30);
  }

  expect(refined).not.toHaveBeenCalled();

  renderer.show(done(engine.commit()));
  await burst();

  renderer.dispose();
});
