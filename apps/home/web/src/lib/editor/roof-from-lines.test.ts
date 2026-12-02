/// <reference types="bun" />
// Roof from lines (ADR 31, ADR 35 *Tracing*, #926): a tap picks a drawing's lines, every outer
// line an eave until a tap makes it a gable end; Enter or "Dach erzeugen" makes the roof at once,
// 3 m eaves at 35°, one undo step, left selected in Resize.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import type { Derived, Engine, Id } from "@sunreye/scene";
import { expect, test } from "bun:test";
import { bench, clickAt, clickOn, documentOf, key, saved } from "./editor.harness.ts";
import { GABLED, ON_GABLED, gabled } from "./shapes.harness.ts";

/** A house traced from above, 10 m by 8 m round the origin, its ridge drawn east to west: two
 * loops, the north and the south face. */
const TRACED = documentOf(
  {
    op: "drawLine",
    points: [
      [-5, -4],
      [5, -4],
      [5, 4],
      [-5, 4],
      [-5, -4],
    ],
  },
  {
    op: "drawLine",
    points: [
      [-5, 0],
      [5, 0],
    ],
  },
);

/** The line the engine finds nearest `place`. */
function lineAt(engine: Engine, place: readonly [number, number]): Id {
  const found = engine.nearby({ place, radius: 0.1 });
  const [edge] = "refused" in found ? [] : found.edges;

  if (edge === undefined) throw new RangeError(`no line at ${place.join(" ")}`);

  return edge.id;
}

/** A document without its id counter. */
const uncounted = (document: string): string => document.replace(/"nextId":\d+,/u, "");

/** The middles of the traced house's gable ends: the west and east walls' halves. */
const GABLE_ENDS = [
  [-5, -2],
  [-5, 2],
  [5, -2],
  [5, 2],
] as const;

test("in Roof from lines, chosen with F, a tap on a line picks its drawing: every outer line an eave", () => {
  const { editor, engine } = bench(TRACED);

  expect(key(editor, "f")).toBe(true);
  expect(editor.view.mode).toBe("roofFromLines");

  clickOn(editor, [0, 4]);

  const ridge = lineAt(engine, [0, 0]);

  expect(editor.view.traced?.lines).toHaveLength(7);
  expect(editor.view.traced?.lines).toContain(ridge);
  expect(editor.view.traced?.eaves).toHaveLength(6);
  expect(editor.view.traced?.eaves).not.toContain(ridge);
  expect(editor.view.traced?.gables).toEqual([]);
});

test("in Roof from lines a tap on an outer line makes it a gable end and a second an eave, named", () => {
  const { editor, engine } = bench(TRACED);
  const south = lineAt(engine, [0, 4]);

  key(editor, "f");
  clickOn(editor, [0, 4]);
  clickOn(editor, [0, 4]);

  expect(editor.view.traced?.gables).toEqual([south]);
  expect(editor.view.traced?.eaves).not.toContain(south);
  expect(editor.view.label?.name).toBe("gable");

  clickOn(editor, [0, 4]);

  expect(editor.view.traced?.gables).toEqual([]);
  expect(editor.view.traced?.eaves).toContain(south);
  expect(editor.view.label?.name).toBe("eave");
});

test("in Roof from lines Enter makes the roof at 3 m eaves and 35°, one undo step, selected in Resize", () => {
  const { editor, engine } = bench(TRACED);
  const before = saved(engine);

  key(editor, "f");
  clickOn(editor, [0, 4]);

  for (const end of GABLE_ENDS) clickOn(editor, end);

  expect(key(editor, "Enter")).toBe(true);

  const [part] = editor.view.selection;
  const reading = engine.read(part === undefined ? [] : [part]);
  const values: readonly Derived[] = "refused" in reading ? [] : [...reading.derived.values()];

  expect(editor.view.mode).toBe("resize");
  expect(values.find(({ kind }) => kind === "part")).toMatchObject({ eaveHeight: 3 });

  const pitches: readonly number[] = values.flatMap((value) =>
    value.kind === "face" ? [value.pitch] : [],
  );

  expect(pitches).toEqual([expect.closeTo(35, 9), expect.closeTo(35, 9)]);

  key(editor, "z", { ctrl: true });

  // The trial taken back gave out ids that are not given again: only the counter is past them.
  expect(uncounted(saved(engine))).toBe(uncounted(before));
});

test("in Roof from lines the menu ticks what the line is, and Enter's row is the roof", () => {
  const { editor, engine } = bench(TRACED);
  const north = lineAt(engine, [0, -4]);

  key(editor, "f");
  clickOn(editor, [0, 4]);
  clickOn(editor, [0, -4], { button: 2 });

  expect(editor.view.menu?.items).toEqual([
    { action: "eave", ticked: true },
    { action: "gable" },
    { action: "step" },
    { action: "makeRoof", enter: true },
  ]);

  editor.act("gable");

  expect(editor.view.traced?.gables).toEqual([north]);

  clickOn(editor, [0, -4], { button: 2 });

  expect(
    editor.view.menu?.items.flatMap(({ ticked }, at) => (ticked === true ? [at] : [])),
  ).toEqual([1]);

  editor.act("step");
  editor.act("eave");

  expect(editor.view.traced).toMatchObject({ gables: [], steps: [] });
});

test("in Roof from lines the menu marks a step, and the roof takes it", () => {
  const { editor, engine, calls } = bench(TRACED);
  const north = lineAt(engine, [0, -4]);

  key(editor, "f");
  clickOn(editor, [0, 4]);
  clickOn(editor, [0, -4], { button: 2 });
  editor.act("step");

  expect(editor.view.traced?.steps).toEqual([north]);

  for (const end of GABLE_ENDS) clickOn(editor, end);

  editor.act("makeRoof");

  const roofs = calls.flatMap((call) =>
    call.name === "apply" && call.args[0].op === "roofFromLines" ? [call.args[0]] : [],
  );

  expect(roofs.at(-1)).toMatchObject({ steps: [north], eaveHeight: 3, standing: "ground" });
  expect(roofs.at(-1)?.eaves).not.toContain(north);
});

/** A place on the gabled house's south face, x and z: its height there. */
const onSouthFace = (x: number, z: number) => [x, 6 - z * 0.75, z] as const;

test("in Roof from lines a drawing on a face of the part selected makes a part standing on it", () => {
  const { editor, engine, calls } = bench(gabled());

  clickAt(editor, ON_GABLED);
  key(editor, "l");

  for (const [x, z] of [
    [-3, 1.5],
    [-1, 1.5],
    [-1, 3],
    [-3, 3],
    [-3, 1.5],
  ] as const)
    clickAt(editor, onSouthFace(x, z));

  key(editor, "Escape");
  key(editor, "f");
  clickAt(editor, onSouthFace(-2, 3));
  key(editor, "Enter");

  const roofs = calls.flatMap((call) =>
    call.name === "apply" && call.args[0].op === "roofFromLines" ? [call.args[0]] : [],
  );

  expect(roofs.at(-1)).toMatchObject({ standing: { face: GABLED.faces[0] }, eaveHeight: 3 });

  const [part] = editor.view.selection;
  const reading = engine.read(part === undefined ? [] : [part]);

  const pitches: readonly number[] =
    "refused" in reading
      ? []
      : [...reading.derived.values()].flatMap((value) =>
          value.kind === "face" ? [value.pitch] : [],
        );

  // Its own face rises at 35°, whatever the face it stands on.
  expect(pitches).toEqual([expect.closeTo(35, 9)]);
  expect(editor.view.mode).toBe("resize");
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.selection).toHaveLength(1);
});
