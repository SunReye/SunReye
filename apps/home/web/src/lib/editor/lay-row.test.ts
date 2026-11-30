/// <reference types="bun" />
// Lay row (ADR 31, #957): Module's mode on P. It asks for a roof face until one is selected; a
// press and drag on it lays a row of modules, a tap one, each one undo step. A refused preview
// keeps the last valid row and draws it red. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, bench, clickAt, documentOf, key, named } from "./editor.harness.ts";
import { DATASHEET, ROOF, row, SOUTH, TYPED } from "./modules.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

/** Module with Lay row chosen on a typed roof, and the south face selected unless `face` is not. */
function laying({ face = true } = {}): ReturnType<typeof bench> {
  const benched = bench(documentOf(ROOF, TYPED));

  benched.editor.filter("module");

  if (face) clickAt(benched.editor, onSouth([5, 6.5]));

  key(benched.editor, "p");

  return benched;
}

const modulesOf = (engine: ReturnType<typeof bench>["engine"]): number[] =>
  engine
    .elements()
    .filter(({ kind }) => kind === "module")
    .map(({ id }) => id);

test("in Module P chooses Lay row, which asks for a roof face until a click selects one", () => {
  const { editor } = laying({ face: false });

  expect(editor.view.mode).toBe("layRow");
  expect(editor.view.asks).toBe("face");

  clickAt(editor, onSouth([5, 6.5]));

  expect(editor.view.selection).toEqual([SOUTH]);
  expect(editor.view.asks).toBeUndefined();
  expect(editor.view.mode).toBe("layRow");
});

test("in Lay row a press and drag on the selected face lays a row as one undo step", () => {
  const { editor, engine, calls } = laying();

  calls.length = 0;
  aimedAt(editor, "down", onSouth([2, 6.5]));
  aimedAt(editor, "move", onSouth([3, 6.5]));
  aimedAt(editor, "move", onSouth([3.5, 6.5]));
  aimedAt(editor, "up", onSouth([3.5, 6.5]));

  expect(named(calls).filter((name) => ["begin", "preview", "commit"].includes(name))).toEqual([
    "begin",
    "preview",
    "preview",
    "commit",
  ]);
  expect(calls.find(({ name }) => name === "begin")?.args).toMatchObject([
    { op: "layRow", face: SOUTH },
  ]);
  expect(modulesOf(engine)).toEqual([15, 16]);

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine)).toEqual([]);
});

test("in Lay row a tap on the selected face lays one module", () => {
  const { editor, engine } = laying();

  clickAt(editor, onSouth([5, 6.5]));

  expect(modulesOf(engine)).toEqual([15]);
});

test("in Lay row a refused preview keeps the last valid row and draws it red, and Esc takes it back", () => {
  const { editor, engine } = laying();

  aimedAt(editor, "down", onSouth([6, 6.5]));
  aimedAt(editor, "move", onSouth([8.5, 6.5]));

  const valid = modulesOf(engine);

  // Out on the overhang the fourth module crosses the setback 0.3 m in from the gable's edge.
  aimedAt(editor, "move", onSouth([10.2, 6.5]));

  expect(valid).toHaveLength(3);
  expect(editor.view.refused?.code).toBe("crossed_setback");
  expect(modulesOf(engine)).toEqual(valid);
  expect(editor.view.red.filter((id) => valid.includes(id))).toEqual(valid);

  key(editor, "escape");

  expect(modulesOf(engine)).toEqual([]);
  expect(editor.view.red).toEqual([]);
});

test("in Lay row with no module type it asks for one, and a press is refused", () => {
  const { editor, engine } = bench(documentOf(ROOF));

  editor.filter("module");
  key(editor, "p");

  expect(editor.view.asks).toBe("type");

  // The first click selects the face; the second lays nothing.
  clickAt(editor, onSouth([5, 6.5]));

  expect(editor.view.asks).toBe("type");

  clickAt(editor, onSouth([5, 6.5]));
  clickAt(editor, onSouth([5, 6.5]));

  expect(editor.view.refused?.code).toBe("no_module_type");
  expect(modulesOf(engine)).toEqual([]);
});

test("in Lay row the ask for a module type clears once the document holds one", () => {
  const { editor } = bench(documentOf(ROOF));

  editor.filter("module");
  key(editor, "p");
  clickAt(editor, onSouth([5, 6.5]));

  expect(editor.view.asks).toBe("type");

  editor.enter({ moduleType: DATASHEET });

  expect(editor.view.asks).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(editor.view.asks).toBe("type");
});

test("in Select a click on a module in Module picks it", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.filter("module");
  clickAt(editor, onSouth([5, 6.5]));

  expect(editor.view.selection).toEqual([15]);
  expect(editor.view.inspected).toMatchObject([{ id: 15, kind: "module" }]);
  // Outlined as any picked object is, though a module has no mesh of its own.
  expect(editor.view.outline.selected).toEqual([15]);
});

test("in Select a module or its field picked takes each verb without throwing, refused where it is", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.filter("module");

  for (const picked of [15, 14]) {
    if (picked === 15) clickAt(editor, onSouth([5, 6.5]));
    else editor.select(picked);

    clickAt(editor, onSouth([5, 6.5]), { button: 2 });

    for (const verb of ["move", "rotate", "resize", "duplicate", "copy", "paste"] as const) {
      expect(() => {
        editor.act(verb);
        key(editor, "escape");
      }).not.toThrow();
    }
  }
});

test("in Lay row a field set landscape in the inspector lays its new modules landscape", () => {
  // Module 15 of field 14, portrait, at x 2.
  const { editor, engine } = bench(documentOf(ROOF, TYPED, row([2, 6.5])));

  editor.filter("module");
  editor.select(14);
  editor.enter({ ids: [14], property: "orientation", value: "landscape" });
  clickAt(editor, onSouth([7, 6.5]));
  key(editor, "p");
  clickAt(editor, onSouth([7, 6.5]));

  const reading = engine.read([16]);
  const value = "refused" in reading ? undefined : reading.derived.get(16);

  expect(value).toMatchObject({ kind: "module", field: 14, orientation: "landscape" });
});

test("in Lay row a face without a field lays its first modules in the orientation chosen", () => {
  const { editor, engine } = laying();

  expect(editor.view.laying.orientation).toBe("portrait");

  editor.enter({ laying: { orientation: "landscape" } });
  clickAt(editor, onSouth([5, 6.5]));

  const reading = engine.read([14, 15]);

  expect("refused" in reading ? undefined : reading.derived.get(14)).toMatchObject({
    kind: "moduleField",
    orientation: "landscape",
  });
  expect("refused" in reading ? undefined : reading.derived.get(15)).toMatchObject({
    kind: "module",
    orientation: "landscape",
  });
});
