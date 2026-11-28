// The editor's drag frame (#930, ADR 31 *Benchmark*): one preview, one mesh update and one redraw
// on the benchmark house, through the real engine and renderer, in Chromium at the CPU throttle
// `VITE_BENCH_RATE` and the 3D quality `VITE_BENCH_LEVEL`. It judges nothing: it prints what it
// measured for `bun run bench:editor` to gather. Each redraw runs at once and the GPU finishes it
// before the next begins, so the time is the main thread's alone and the GPU's is asked of the
// browser's timer beside it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays, and three.js draws with the rest. */
import { expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { fetchWasm } from "@sunreye/builder/editor";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { perf } from "../../../../../../packages/builder/src/scene/perf.svelte.ts";
import { quality } from "../../../../../../packages/builder/src/scene/quality.svelte.ts";
import { gpuOf, type Level } from "../../../../../../packages/builder/src/scene/quality.ts";
import house from "../../../../../../crates/scene/benches/operations/house.json?raw";
import { playFrame } from "../motion/clock.harness.ts";

/** The previews of one drag, as the engine's benchmark has them. */
const STEPS = 60;

const LEVELS: readonly Level[] = ["low", "medium", "high", "ultra"];

const RATE = Number(import.meta.env["VITE_BENCH_RATE"] ?? 4);
const LEVEL = LEVELS.find((level) => level === import.meta.env["VITE_BENCH_LEVEL"]) ?? "high";

/** The benchmark house is building 13; the drag moves all of it, a little further each step. */
function drag(step: number): Operation {
  const far = step * 0.05;

  return { op: "move", ids: [13], offset: [far, far / 2] };
}

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

interface Spread {
  readonly median: number;
  readonly longest: number;
}

/** The middle and the longest of `times`, in milliseconds. */
function spread(times: readonly number[]): Spread {
  const sorted = times.toSorted((a, b) => a - b);

  return {
    median: sorted[Math.floor(sorted.length / 2)] ?? Number.NaN,
    longest: sorted.at(-1) ?? Number.NaN,
  };
}

/** A fixed amount of plain script work, in milliseconds: what the same throttle takes of it is the
 * machine's speed, which a drag frame's time is divided by. */
function calibration(): number {
  const start = performance.now();
  const cells = new Float64Array(4096);
  let sum = 0;

  for (let round = 0; round < 400; round++)
    for (let i = 0; i < cells.length; i++) {
      cells[i] = Math.sqrt((cells[i] ?? 0) + i * 1.0001 + round);
      sum += cells[i] ?? 0;
    }

  // Read, so the loop is kept.
  if (sum < 0) throw new RangeError("no");

  return performance.now() - start;
}

/** Lets the page take its turn: the GPU timer's queries settle across it. */
function later(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
}

/** The renderer on a 1080p canvas, the engine holding the house, and the studio they draw in. */
async function rig() {
  await page.viewport(1920, 1080);
  quality.choice = LEVEL;

  const canvas = document.createElement("canvas");

  canvas.style.cssText = "position:fixed;left:0;top:0;width:1920px;height:1080px";
  document.body.append(canvas);

  const renderer = new Renderer(canvas);
  const engine = openEngine(await fetchWasm());

  renderer.resize({ width: 1920, height: 1080 });
  renderer.look({ camera: { target: [8, 0, 8], azimuth: 35, elevation: 35, distance: 42 } });
  renderer.show(done(engine.load(house)));

  const studio = perf.studio;

  if (studio === undefined) throw new TypeError("no studio");

  return { canvas, renderer, engine, studio, probe: studio.measure() };
}

type Rig = Awaited<ReturnType<typeof rig>>;

/** Every program compiled and the first frames drawn, outside the throttle. */
function warm({ renderer, engine }: Rig): void {
  for (let i = 0; i < 6; i++) playFrame();

  engine.begin(drag(0));
  renderer.show(done(engine.preview(drag(1))));
  playFrame();
  renderer.show(done(engine.cancel()));
  playFrame();
}

/** What each of the 60 previews took, by part of the frame. */
interface Samples {
  readonly preview: number[];
  readonly show: number[];
  readonly redraw: number[];
  readonly total: number[];
  readonly script: number[];
  readonly gpu: number[];
}

/** The drag of the house: each step is timed as one preview, one mesh update and one redraw. */
async function dragged({ renderer, engine, studio, probe }: Rig): Promise<Samples> {
  const samples: Samples = { preview: [], show: [], redraw: [], total: [], script: [], gpu: [] };

  done(engine.begin(drag(0)));

  for (let step = 1; step <= STEPS; step++) {
    const start = performance.now();
    const answer = done(engine.preview(drag(step)));
    const previewed = performance.now();

    renderer.show(answer);

    const shown = performance.now();

    playFrame();

    const end = performance.now();

    samples.preview.push(previewed - start);
    samples.show.push(shown - previewed);
    samples.redraw.push(end - shown);
    samples.total.push(end - start);
    samples.script.push(probe.last?.script ?? Number.NaN);

    // Outside the time: the GPU finishes this frame before the next begins, so no draw call waits
    // on a queue the last frames filled, and its own time has arrived where the browser measures it.
    studio.renderer.getContext().finish();
    // oxlint-disable-next-line eslint/no-await-in-loop -- one frame at a time, by design.
    await later();

    if (probe.gpu !== null) samples.gpu.push(probe.gpu);
  }

  engine.commit();

  return samples;
}

/** Each time by part, in milliseconds and divided by the calibration's. */
function over(times: readonly number[], calibrated: number) {
  return { ...spread(times), ratio: spread(times.map((time) => time / calibrated)) };
}

/** What the run found, one fact a line for `bun run bench:editor`: a name, then its value. */
function reported(
  { studio, probe }: Pick<Rig, "studio" | "probe">,
  samples: Samples,
  calibrated: number,
): string[] {
  const frame = probe.last;
  const gpu = samples.gpu.length === 0 ? null : spread(samples.gpu);
  const total = over(samples.total, calibrated);

  const facts: readonly (readonly [string, number | string])[] = [
    ["rate", RATE],
    ["level", studio.look.level],
    ["occlusion", String(studio.occlusion)],
    ["gpu", gpuOf(studio.renderer.getContext()) ?? "unknown"],
    ["pixelRatio", studio.pixelRatio],
    ["draws", frame?.calls ?? 0],
    ["triangles", frame?.triangles ?? 0],
    ["calibration", calibrated],
    ["preview", over(samples.preview, calibrated).median],
    ["show", over(samples.show, calibrated).median],
    ["redraw", over(samples.redraw, calibrated).median],
    ["median", total.median],
    ["longest", total.longest],
    ["medianRatio", total.ratio.median],
    ["longestRatio", total.ratio.longest],
    ["gpuMedian", gpu === null ? "unavailable" : gpu.median],
  ];

  return facts.map(([name, value]) => `BENCH ${name} ${value}`);
}

test("a drag frame on the benchmark house", async () => {
  const bench: Rig = await rig();

  warm(bench);
  await cdp().send("Emulation.setCPUThrottlingRate", { rate: RATE });
  await later();

  const calibrated = spread(Array.from({ length: 30 }, calibration)).median;
  const samples = await dragged(bench);

  await cdp().send("Emulation.setCPUThrottlingRate", { rate: 1 });

  const report = reported(bench, samples, calibrated);

  console.log(report.join("\n"));
  bench.renderer.dispose();
  bench.canvas.remove();
  expect(samples.total).toHaveLength(STEPS);
});
