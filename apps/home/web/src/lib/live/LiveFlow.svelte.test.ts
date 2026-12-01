// The dashboard's flow lines with the live power (#985): fed ticks keep the scene drawing while a
// line carries power, a tick that leaves every line resting stops it, and a tick that changes no
// line draws nothing. Frames are counted on the composer, on the test's fake clock. An equipment
// object whose device the plant lacks is not drawn (#982).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's lines and the plant's devices, read in place. */
import "../../app.css";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/canvas";
import type { LiveLines } from "@sunreye/builder";
import { openEngine, type FlowLine } from "@sunreye/scene";
import { played, watched } from "../editor/canvas.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { HOUSE } from "./live-scene.harness.ts";
import { lineFlows } from "./line-flows.ts";
import LiveScene from "./LiveScene.svelte";

const wasm = await fetchWasm();

/** The harness's house with inverter 13 of device 1 on its south wall: one line, to the grid. */
function equipped(): string {
  const engine = openEngine(wasm);

  engine.load(HOUSE);
  engine.apply({
    op: "add",
    object: { kind: "equipment", equipment: "inverter", device: 1 },
    place: { part: 2, edge: 8, offset: 2 },
  });

  const saved = engine.save();

  if (saved instanceof Object) throw new TypeError(saved.refused.code);

  return saved;
}

beforeEach(() => {
  localStorage.removeItem("sunreye.dashboard.view");
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("a line carrying power keeps the scene drawing; resting, or an unchanged tick, draws nothing", async () => {
  let watts = $state(4800);
  let read: readonly FlowLine[] = [];

  const flows = (lines: readonly FlowLine[]): LiveLines => {
    read = lines;

    return {
      states: lineFlows(lines, {
        values: { 1: { "inverter.power": watts } },
        devices: new Set([1]),
        sceneStrings: {},
        ceiling: 10_000,
      }),
      still: false,
    };
  };

  const onready = vi.fn<() => void>();

  await render(LiveScene, { wasm, document: equipped(), flows, onready });
  await settle(() => onready.mock.calls.length > 0 && read.length === 1);

  const frames = watched();

  played();
  played();

  // Each frame of the fake clock draws: the dashes travel.
  expect(frames().frames).toBeGreaterThanOrEqual(10);

  watts = 0;
  await settle(() => true);
  played();
  frames();
  played();

  expect(frames().frames).toBe(0);

  // The same reading again: nothing changes, nothing is drawn.
  watts = 0.2;
  await settle(() => true);
  played();

  expect(frames().frames).toBe(0);
});

/** The inverter's line carrying 4.8 kW, whatever the plant hands over. */
const flowing = (lines: readonly FlowLine[]): LiveLines => ({
  states: lineFlows(lines, {
    values: { 1: { "inverter.power": 4800 } },
    devices: new Set([1]),
    sceneStrings: {},
    ceiling: 10_000,
  }),
  still: false,
});

/** The meshes each frame draws while the inverter's line flows, the plant handing over `plant`,
 * or none. */
async function meshesEachFrame(plant?: ReadonlySet<number>): Promise<number> {
  const onready = vi.fn<() => void>();

  const shown = await render(LiveScene, {
    wasm,
    document: equipped(),
    plant,
    flows: flowing,
    onready,
  });

  await settle(() => onready.mock.calls.length > 0);

  const frames = watched();

  // The first frames after the scene shows may redraw its shadows: what follows is steady.
  played();
  frames();
  played();

  const { frames: drawn, meshes } = frames();

  await shown.unmount();

  return meshes / drawn;
}

test("an equipment object of a device the plant lacks is not drawn; with no plant, every one is", async () => {
  const handed = await meshesEachFrame(new Set([1]));
  const lacking = await meshesEachFrame(new Set([2]));

  expect(lacking).toBeLessThan(handed);
  // Devices that could not be read hide nothing.
  expect(await meshesEachFrame()).toBe(handed);
});
