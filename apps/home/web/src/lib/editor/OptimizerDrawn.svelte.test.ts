// What the renderer draws of optimizers and micro-inverters (#969, #971, ADR 34): a marker on each
// module under one, in every mode, and none on a module without one; no marker stands on its own. Nothing here judges
// a pixel: which modules are marked is `optimizers.test.ts`'s.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { played } from "./canvas.harness.ts";
import { microInverterTyped, optimizerTyped, ROOF, row, TYPED } from "./modules.harness.ts";

const wasm = await fetchWasm();

/** What the engine answered; a refusal fails the test. */
function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The instances of each instanced draw since it was last asked. */
function watchedInstances(): () => Set<number> {
  const draws = vi.spyOn(WebGL2RenderingContext.prototype, "drawElementsInstanced");

  return () => {
    const seen = new Set(draws.mock.calls.map(([, , , , instances]) => instances));

    draws.mockClear();

    return seen;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("a module under an optimizer is marked, and none once it has none", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const drawn = watchedInstances();

  renderer.resize({ width: 400, height: 300 });

  // A row of three modules, 15 to 17, and 16 under optimizer 19 of type 18.
  for (const operation of [ROOF, TYPED, row([2, 6.5], [4.4, 6.5]), optimizerTyped("P1")])
    renderer.show(done(engine.apply(operation)));

  renderer.show(done(engine.apply({ op: "attach", ids: [16], type: 18 })));
  renderer.look({ camera: OPENING, optimizing: { optimizer: { marked: [] } } });
  played();

  const unmarked = drawn();

  renderer.look({ camera: OPENING, optimizing: { optimizer: { marked: [16] } } });
  played();

  // Beside what was drawn before, one more instanced draw: the one module's marker.
  expect(drawn().difference(unmarked)).toEqual(new Set([1]));

  renderer.look({ camera: OPENING, optimizing: { optimizer: { marked: [] } } });
  played();

  expect(drawn()).toEqual(unmarked);

  renderer.dispose();
});

test("a module under a micro-inverter is marked by a draw of its own, apart from an optimizer's", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const drawn = watchedInstances();

  renderer.resize({ width: 400, height: 300 });

  // A row of three modules, 15 to 17, and 16 under a micro-inverter of type 18.
  for (const operation of [ROOF, TYPED, row([2, 6.5], [4.4, 6.5]), microInverterTyped("M1")])
    renderer.show(done(engine.apply(operation)));

  renderer.show(done(engine.apply({ op: "attach", ids: [16], type: 18 })));
  renderer.look({ camera: OPENING, optimizing: { optimizer: { marked: [] } } });
  played();

  const unmarked = drawn();

  renderer.look({ camera: OPENING, optimizing: { microInverter: { marked: [16] } } });
  played();

  // Beside what was drawn before, one more instanced draw: the one module's marker.
  expect(drawn().difference(unmarked)).toEqual(new Set([1]));

  renderer.look({ camera: OPENING, optimizing: { optimizer: { marked: [] } } });
  played();

  expect(drawn()).toEqual(unmarked);

  renderer.dispose();
});
