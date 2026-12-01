// What the renderer draws of the flow lines (#984, ADR 34 *The grid object and flow lines*): each
// line the engine answers, a wide line (one instanced draw a pass) in every mode, gone with what
// it ran from. Its looks are `flow-draw.test.ts`'s.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { played } from "./canvas.harness.ts";
import { ROOF } from "./modules.harness.ts";

const wasm = await fetchWasm();

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The instanced draws made since it was last asked: a wide line's segments are instances. */
function watchedLines(): () => number {
  const drawn = vi.spyOn(WebGL2RenderingContext.prototype, "drawElementsInstanced");

  return () => {
    const count = drawn.mock.calls.length;

    drawn.mockClear();

    return count;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const INVERTER = {
  op: "add",
  object: { kind: "equipment", equipment: "inverter", device: 7 },
  place: { part: 2, edge: 8, offset: 2 },
} as const;

test("a flow line is drawn through its points in every mode and goes with what it ran from", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const lines = watchedLines();

  renderer.resize({ width: 400, height: 300 });
  renderer.show(done(engine.apply(ROOF)));
  renderer.look({ camera: OPENING, mode: "select" });
  played();
  lines();
  renderer.look({ camera: OPENING, mode: "select" });
  played();

  // The roof's trim is instanced too: what a frame draws without a line.
  const bare = lines();
  const added = done(engine.apply(INVERTER));
  const [line] = added.lines;

  renderer.show(added);
  played();
  lines();

  for (const mode of ["select", "wire"] as const) {
    renderer.look({ camera: OPENING, mode });
    played();

    expect(lines(), mode).toBeGreaterThan(bare);
  }

  renderer.show(done(engine.apply({ op: "delete", ids: [line?.from ?? 0] })));
  played();

  lines();
  renderer.look({ camera: OPENING, mode: "select" });
  played();

  expect(lines()).toBe(bare);

  renderer.dispose();
});
