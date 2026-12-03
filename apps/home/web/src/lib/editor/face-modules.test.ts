/// <reference types="bun" />
// A roof face's modules in Module (ADR 31, ADR 35, #958): Fill face and Clear face from the face's
// menu and the inspector, Delete on a face clearing it, and a module's and a field's own settings
// and removal, each one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ROOF, row, SOUTH, TYPED } from "./modules.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

const modulesOf = (engine: ReturnType<typeof bench>["engine"]): number[] =>
  engine
    .elements()
    .filter(({ kind }) => kind === "module")
    .map(({ id }) => id);

const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a face's menu in Module offers Fill face, which fills it as one step", () => {
  const { editor, engine, calls } = bench(documentOf(ROOF, TYPED));

  editor.filter("module");
  clickAt(editor, onSouth([5, 6]), { button: 2 });

  expect(menuOf(editor)).toContain("fillFace");
  expect(menuOf(editor)).not.toContain("clearFace");

  calls.length = 0;
  editor.act("fillFace", "menu");

  // The builder's own rules, and portrait on a face without a field.
  expect(applied(calls)).toEqual([
    {
      op: "fillFace",
      face: SOUTH,
      rules: { gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
      orientation: "portrait",
    },
  ]);
  expect(modulesOf(engine)).toHaveLength(24);

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine)).toEqual([]);
});

test("in Select Fill face lays by the gap, centring, margin and orientation chosen, none stored", () => {
  const { editor, engine, calls } = bench(documentOf(ROOF, TYPED));

  editor.filter("module");
  clickAt(editor, onSouth([5, 6]));
  editor.enter({
    laying: { gap: 0.1, alignment: "centred", keepOut: 0.5, orientation: "landscape" },
  });
  calls.length = 0;
  editor.act("fillFace");

  expect(applied(calls)).toEqual([
    {
      op: "fillFace",
      face: SOUTH,
      rules: { gap: 0.1, alignment: "centred", keepOut: 0.5 },
      orientation: "landscape",
    },
  ]);
  expect(modulesOf(engine).length).toBeGreaterThan(0);
  // They are the operation's: the document holds no fill rule (ADR 34).
  expect(engine.save()).not.toMatch(/gap|alignment|keepOut/u);
});

test("in Select a face's field keeps its own orientation for Fill face", () => {
  const { editor, calls } = bench(documentOf(ROOF, TYPED, row([2, 6.5])));

  editor.filter("module");
  clickAt(editor, onSouth([8, 6]));
  editor.enter({ laying: { orientation: "landscape" } });
  calls.length = 0;
  editor.act("fillFace");

  expect(applied(calls)).toEqual([
    { op: "fillFace", face: SOUTH, rules: { gap: 0.02, alignment: "lowerLeft", keepOut: 0 } },
  ]);
});

test("in Select a gap under 2 cm is 2 cm, each in whole centimetres; a margin under zero is not taken", () => {
  const { editor } = bench(documentOf(ROOF, TYPED));

  editor.enter({ laying: { gap: 0.01 } });

  expect(editor.view.laying.gap).toBe(0.02);

  editor.enter({ laying: { keepOut: -0.1 } });
  editor.enter({ laying: { gap: Number.NaN } });
  // Whole centimetres, as the inspector shows them.
  editor.enter({ laying: { gap: 0.024, keepOut: 0.126 } });

  expect(editor.view.laying).toMatchObject({ gap: 0.02, keepOut: 0.13 });

  editor.enter({ laying: { keepOut: 0 } });

  expect(editor.view.laying).toEqual({
    orientation: "portrait",
    gap: 0.02,
    alignment: "lowerLeft",
    keepOut: 0,
  });
});

test("in Select a face with modules is cleared from its menu, the inspector and by Delete", () => {
  const { editor, engine, calls } = bench(documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5])));

  editor.filter("module");
  clickAt(editor, onSouth([8, 6]), { button: 2 });

  expect(menuOf(editor)).toContain("clearFace");

  calls.length = 0;
  editor.act("clearFace", "menu");

  expect(applied(calls)).toEqual([{ op: "delete", ids: [14] }]);
  expect(modulesOf(engine)).toEqual([]);

  key(editor, "z", { ctrl: true });
  clickAt(editor, onSouth([8, 6]));

  expect(editor.view.selection).toEqual([SOUTH]);

  // The inspector's button asks the same.
  editor.act("clearFace");

  expect(modulesOf(engine)).toEqual([]);

  key(editor, "z", { ctrl: true });

  // Delete on the face in Module clears it, and leaves the face.
  expect(key(editor, "Delete")).toBe(true);
  expect(applied(calls).at(-1)).toEqual({ op: "delete", ids: [14] });
  expect(modulesOf(engine)).toEqual([]);
  expect(engine.elements().some(({ id }) => id === SOUTH)).toBe(true);
});

test("in Select a module's orientation is set in the inspector, and it is removed by Delete", () => {
  const { editor, engine } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.filter("module");
  clickAt(editor, onSouth([5, 6.5]));
  editor.enter({ ids: [15], property: "orientation", value: "landscape" });

  const reading = engine.read([15]);
  const value = "refused" in reading ? undefined : reading.derived.get(15);

  expect(value?.kind === "module" && value.orientation).toBe("landscape");

  editor.act("delete");

  // The last module takes its field.
  expect(engine.elements().filter(({ kind }) => kind === "moduleField")).toEqual([]);
});

test("in Select the ⋯ of a face holding modules offers Clear face, which clears it as one step", () => {
  const { editor, engine } = bench(documentOf(ROOF, TYPED));

  editor.filter("module");
  clickAt(editor, onSouth([5, 6]));
  editor.menu([40, 40]);

  expect(menuOf(editor)).not.toContain("clearFace");

  editor.act("fillFace");
  editor.menu([40, 40]);

  expect(menuOf(editor)).toContain("clearFace");

  editor.act("clearFace", "menu");

  expect(modulesOf(engine)).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine)).toHaveLength(24);
});
