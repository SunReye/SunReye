// What the renderer draws of Wire (#960, ADR 35 *Strings: Wire mode*): in Wire each string's
// wiring order is a line and the modules to wire are outlined, the strings' colours resolved
// from the page's tokens; outside Wire none of it is drawn. Nothing here judges a pixel: the
// tints and the lines' places are `model-wires.test.ts`'s.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { played } from "./canvas.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const wasm = await fetchWasm();

/** What the engine answered; a refusal fails the test. */
function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The corners of each line strip and each line loop drawn since it was last asked. */
function watchedLines(): () => { strips: number[]; loops: number[] } {
  const lines = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");

  return () => {
    const of = (drawn: number): number[] =>
      lines.mock.calls.flatMap(([mode, , count]) => (mode === drawn ? [count] : []));

    const seen = {
      strips: of(WebGL2RenderingContext.LINE_STRIP),
      loops: of(WebGL2RenderingContext.LINE_LOOP),
    };

    lines.mockClear();

    return seen;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("in Wire a string's wiring order and the modules to wire are drawn, and outside Wire neither", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const drawn = watchedLines();

  renderer.resize({ width: 400, height: 300 });

  // A row of three modules, 15 to 17, with 16 and 15 wired into string 18.
  for (const operation of [ROOF, TYPED, row([2, 6.5], [4.4, 6.5])])
    renderer.show(done(engine.apply(operation)));

  renderer.show(done(engine.apply({ op: "wire", ids: [16, 15], into: "new" })));

  const wiring = { strings: [{ colour: "var(--chart-1)", values: { modules: [16, 15] } }] };

  renderer.look({ camera: OPENING, mode: "wire", wiring, toWire: [17] });
  played();

  const wired = drawn();

  // The string's line through two modules and the one module to wire's, each drawn each frame.
  expect(new Set(wired.strips)).toEqual(new Set([2, 1]));
  expect(new Set(wired.loops)).toEqual(new Set([4]));

  renderer.look({ camera: OPENING, mode: "select", wiring });
  played();

  expect(drawn()).toEqual({ strips: [], loops: [] });

  renderer.dispose();
});
