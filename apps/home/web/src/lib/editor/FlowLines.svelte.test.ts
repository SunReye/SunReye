// What the renderer draws of the flow lines (#984, ADR 34 *The grid object and flow lines*): each
// line the engine answers, as a line strip through its points in every mode, gone with what it
// ran from; direct current in the sun's colour and alternating in the grid's, as the 2D flow.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { Line, LineBasicMaterial } from "three";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { FlowDraw } from "../../../../../../packages/builder/src/editor/flow-draw.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { cssColour } from "../../../../../../packages/builder/src/scene/backdrop.ts";
import { played } from "./canvas.harness.ts";
import { ROOF } from "./modules.harness.ts";

const wasm = await fetchWasm();

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The corners of each line strip drawn since it was last asked. */
function watchedStrips(): () => number[] {
  const drawn = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");

  return () => {
    const strips = drawn.mock.calls.flatMap(([mode, , count]) =>
      mode === WebGL2RenderingContext.LINE_STRIP ? [count] : [],
    );

    drawn.mockClear();

    return strips;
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
  const strips = watchedStrips();

  renderer.resize({ width: 400, height: 300 });
  renderer.show(done(engine.apply(ROOF)));

  const added = done(engine.apply(INVERTER));
  const [line] = added.lines;

  renderer.show(added);

  for (const mode of ["select", "wire"] as const) {
    renderer.look({ camera: OPENING, mode });
    played();

    expect(new Set(strips()), mode).toEqual(new Set([line?.points.length]));
  }

  renderer.show(done(engine.apply({ op: "delete", ids: [line?.from ?? 0] })));
  played();

  expect(strips()).toEqual([]);

  renderer.dispose();
});

test("direct current is drawn in the sun's colour and alternating in the grid's", () => {
  const flows = new FlowDraw();

  const run = [
    [0, 0, 0],
    [1, 0, 0],
  ] as const;

  flows.show([
    { from: 1, to: 3, kind: "string", current: "dc", points: run },
    { from: 2, to: 0, kind: "inverter", current: "ac", points: run },
  ]);

  const colours = flows.group.children.map((drawn) =>
    drawn instanceof Line && drawn.material instanceof LineBasicMaterial
      ? drawn.material.color.getHexString()
      : "",
  );

  expect(colours).toEqual([
    cssColour("var(--e-solar)").getHexString(),
    cssColour("var(--e-import)").getHexString(),
  ]);
  expect(colours[0]).not.toBe(colours[1]);

  flows.show([{ from: 1, to: 3, kind: "string", current: "dc", points: [] }]);

  expect(flows.group.children).toHaveLength(1);

  flows.dispose();
});
