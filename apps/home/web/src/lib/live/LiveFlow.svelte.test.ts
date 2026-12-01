// The dashboard's flow lines with the live power (#985): fed ticks keep the scene drawing while a
// line carries power, a tick that leaves every line resting stops it, and a tick that changes no
// line draws nothing. Frames are counted on the composer, on the test's fake clock.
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
