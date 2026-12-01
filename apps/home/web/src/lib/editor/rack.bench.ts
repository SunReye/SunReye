// The browser's draw of a rack field (#987, ADR 35 *Racks*, ADR 31 *Benchmark*): beside the
// benchmark house, a rack field of one size, `VITE_BENCH_RACK`, is added, then sized a column
// wider over 60 previews, each step timed as one preview, one mesh update and one redraw
// through the real engine and renderer, the main thread's time, at Hoch in Chromium at the CPU
// throttle `VITE_BENCH_RATE`. It judges nothing: it prints what it measured, `BENCH rack <columns>x<rows> <fact> <ms>`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays, and three.js draws with the rest. */
import { expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { openEngine, type Answer, type Operation, type Refused } from "@sunreye/scene";
import { fetchWasm } from "@sunreye/builder/editor";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { perf } from "../../../../../../packages/builder/src/scene/perf.svelte.ts";
import { quality } from "../../../../../../packages/builder/src/scene/quality.svelte.ts";
import house from "../../../../../../crates/scene/benches/operations/house.json?raw";
import { playFrame } from "../motion/clock.harness.ts";

const STEPS = 60;

const RATE = Number(import.meta.env["VITE_BENCH_RATE"] ?? 4);

/** Columns and rows, as `RACKS` in the engine's benchmark has them: each drag makes a column
 * more, the largest's up to the most a rack field holds, 32 by 16. */
const RACKS = [
  [4, 2],
  [8, 4],
  [16, 8],
  [24, 16],
  [31, 16],
] as const;

/** The Flachdach 100 m square east of the house, after its annex's ids: part 139, its level face
 * 148; the rack 149. */
const ROOF: Operation = {
  op: "placeRoof",
  roof: "flachdach",
  corner: [30, 0],
  width: 100,
  depth: 100,
  eaveHeight: 3,
  top: 7,
};

const CENTRE = [80, 50] as const;
const RACK = 149;

/** Metres for `columns` modules 1.134 m wide 2 cm apart, and `rows` 2.61 m apart, the front's
 * depth 1.697 m: a millimetre over each, as the engine's benchmark has them. */
const width = (columns: number): number => columns * 1.154 - 0.02 + 0.001;
const length = (rows: number): number => (rows - 1) * 2.61 + 1.697_132 + 0.001;

const wider = (columns: number, step: number): Operation => ({
  op: "resize",
  id: RACK,
  handle: "width",
  value: width(columns) + (step * 1.2) / STEPS,
});

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The GPU finishes the frame drawn, outside the time: as the drag benchmark, the time is the
 * main thread's alone (ADR 31 *Benchmark*). */
function finished(): void {
  perf.studio?.renderer.getContext().finish();
}

/** A fixed amount of plain script work, in milliseconds, as the drag benchmark's: what the same
 * throttle takes of it is the machine's speed. */
function calibration(): number {
  const start = performance.now();
  const cells = new Float64Array(4096);
  let sum = 0;

  for (let round = 0; round < 400; round++)
    for (let i = 0; i < cells.length; i++) {
      cells[i] = Math.sqrt((cells[i] ?? 0) + i * 1.0001 + round);
      sum += cells[i] ?? 0;
    }

  if (sum < 0) throw new RangeError("no");

  return performance.now() - start;
}

type Probe = ReturnType<NonNullable<typeof perf.studio>["measure"]>;

type Wasm = Awaited<ReturnType<typeof fetchWasm>>;

const median = (times: readonly number[]): number =>
  times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)] ?? Number.NaN;

/** The house and the Flachdach on a fresh engine, drawn, the camera over the rack to come. */
function framed(renderer: Renderer, wasm: Wasm, [columns, rows]: readonly [number, number]) {
  const engine = openEngine(wasm);

  renderer.show(done(engine.load(house)));
  renderer.show(done(engine.apply(ROOF)));
  renderer.look({
    camera: {
      target: [CENTRE[0], 3, CENTRE[1]],
      azimuth: 35,
      elevation: 45,
      distance: Math.max(width(columns), length(rows)) * 1.3 + 20,
    },
  });
  playFrame();
  finished();

  return engine;
}

/** What `answer` took to answer, be shown and drawn, in milliseconds. */
function timed(renderer: Renderer, answer: () => Answer | Refused): number {
  const start = performance.now();

  renderer.show(done(answer()));
  playFrame();

  const took = performance.now() - start;

  finished();

  return took;
}

/** One size's add and drag, each step drawn: milliseconds by fact. */
function measured(
  renderer: Renderer,
  wasm: Wasm,
  [columns, rows]: readonly [number, number],
  probe?: Probe,
) {
  const engine = framed(renderer, wasm, [columns, rows]);

  const add: Operation = {
    op: "add",
    object: { kind: "rackField", width: width(columns), length: length(rows) },
    place: { part: 139, face: 148, centre: CENTRE },
  };

  const added = timed(renderer, () => engine.apply(add));

  done(engine.begin(wider(columns, 0)));

  const steps = Array.from({ length: STEPS }, (_, at) =>
    timed(renderer, () => engine.preview(wider(columns, at + 1))),
  );

  renderer.show(done(engine.commit()));

  const triangles = probe?.last?.triangles ?? 0;

  return { add: added, median: median(steps), longest: Math.max(...steps), triangles };
}

/** The size measured, `VITE_BENCH_RACK` as columns × rows, `31x16`: one a fresh browser, as the
 * drag benchmark's runs are; the engine benchmark's largest where none is named. */
function sizeOf(named: string | undefined): readonly [number, number] {
  const [columns = 0, rows = 0] = (named ?? "").split("x").map(Number);

  return columns > 0 && rows > 0 ? [columns, rows] : (RACKS.at(-1) ?? [4, 2]);
}

/** Lets the page take its turn, as the drag benchmark does before it times. */
function later(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
}

test("a rack field's add and drag", async () => {
  await page.viewport(1920, 1080);
  quality.choice = "high";

  const wasm = await fetchWasm();
  const size = sizeOf(import.meta.env["VITE_BENCH_RACK"]);
  const canvas = document.createElement("canvas");

  canvas.style.cssText = "position:fixed;left:0;top:0;width:1920px;height:1080px";
  document.body.append(canvas);

  const renderer = new Renderer(canvas);

  renderer.resize({ width: 1920, height: 1080 });
  // Every program compiled outside the throttle, on the smallest field.
  measured(renderer, wasm, [4, 2]);

  const probe = perf.studio?.measure();

  await cdp().send("Emulation.setCPUThrottlingRate", { rate: RATE });
  await later();

  const calibrated = median(Array.from({ length: 30 }, calibration));
  const facts = measured(renderer, wasm, size, probe);

  const lines = Object.entries(facts).map(
    ([fact, value]) => `BENCH rack ${size[0]}x${size[1]} ${fact} ${value.toFixed(1)}`,
  );

  await cdp().send("Emulation.setCPUThrottlingRate", { rate: 1 });
  console.log([`BENCH rate ${RATE}`, `BENCH calibration ${calibrated}`, ...lines].join("\n"));
  renderer.dispose();
  canvas.remove();
  expect(lines).toHaveLength(4);
});
