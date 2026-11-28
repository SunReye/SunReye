// What the renderer draws of drawings (#926): a drawing has no mesh, so its lines are drawn from
// its points' and edges' values, each in its style as Roof from lines marks it, with Line's chain
// to the pointer; once walls stand on them they are no longer lines. Nothing here judges a pixel.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { Renderer } from "../../../../../../packages/builder/src/editor/renderer.ts";
import { played } from "./canvas.harness.ts";

const wasm = await fetchWasm();

/** What the engine answered; a refusal fails the test. */
function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

/** The corners of every set of lines drawn since it was last asked, fewest first. */
function watchedLines(): () => number[] {
  const lines = vi.spyOn(WebGL2RenderingContext.prototype, "drawArrays");

  return () => {
    const counts = lines.mock.calls.flatMap(([mode, , count]) =>
      mode === WebGL2RenderingContext.LINES ? [count] : [],
    );

    lines.mockClear();

    return counts.toSorted((a, b) => a - b);
  };
}

/** A rectangle drawn from four clicks: four lines of one drawing. */
const RECTANGLE = {
  op: "drawLine",
  points: [
    [-2, -1],
    [2, -1],
    [2, 2],
    [-2, 2],
    [-2, -1],
  ],
} as const;

/** A gabled house 10 m by 8 m round the origin. */
const GABLE = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
} as const;

afterEach(() => {
  vi.restoreAllMocks();
});

test("a drawing's lines are drawn from their values, styled as Roof from lines marks them", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const corners = watchedLines();

  renderer.resize({ width: 400, height: 300 }, 1);
  renderer.look({ camera: OPENING });

  const drawing = done(engine.apply(RECTANGLE));
  const edges = drawing.created.filter((id) => drawing.changed.derived.get(id)?.kind === "edge");
  const [first = 0, ...rest] = edges;

  renderer.show(drawing);
  played();

  // The four lines, two corners each, in one style.
  expect(corners()).toEqual([8]);

  renderer.look({
    camera: OPENING,
    traced: { lines: edges, eaves: rest, gables: [first], steps: [] },
    line: { from: [0, 0, 0], to: [1, 0, 1] },
  });
  played();

  // The chain to the pointer, a gable end, and three eaves.
  expect(corners()).toEqual([2, 2, 6]);

  renderer.look({ camera: OPENING });
  renderer.show(done(engine.apply({ op: "roofFromLines", edges, eaveHeight: 3 })));
  played();

  // Walls stand on the lines now: they are no longer drawn as lines.
  expect(corners()).toEqual([]);

  renderer.dispose();
});

test("a wall line's edge without a wall, as a dormer's back, is no line; one a step left open is", () => {
  const renderer = new Renderer(document.createElement("canvas"));
  const engine = openEngine(wasm);
  const corners = watchedLines();

  renderer.resize({ width: 400, height: 300 }, 1);
  renderer.look({ camera: OPENING });

  const house = done(engine.apply(GABLE));

  const south = house.created.find((id) => {
    const value = house.changed.derived.get(id);

    return value?.kind === "face" && value.pitch > 0;
  });

  renderer.show(house);
  renderer.show(
    done(
      engine.apply({
        op: "placeDormer",
        dormer: "schleppgaube",
        face: south ?? 0,
        middle: [0, 2],
        width: 2,
        depth: 1.5,
      }),
    ),
  );
  played();

  // The dormer's back lies on its face with no wall over it: no line.
  expect(corners()).toEqual([]);

  const edge = house.created.find((id) => house.changed.derived.get(id)?.kind === "edge");

  renderer.show(done(engine.apply({ op: "delete", ids: [edge ?? 0] })));
  played();

  // The house's other three edges stay as lines, their walls gone.
  expect(corners()).toEqual([6]);

  renderer.dispose();
});
