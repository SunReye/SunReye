/// <reference types="bun" />
// A module field on a balcony's railing side in Module (ADR 31, ADR 35, #992): a click on the
// railing picks its side, Fill face and Lay row hang one row along it, each one undo step, and
// the inspector names what the field lies on. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, bench, clickAt, key } from "./editor.harness.ts";
import { balconied } from "./balconies.harness.ts";
import { applied } from "./line.harness.ts";
import { DATASHEET } from "./modules.harness.ts";

/** Balcony 13 on the south wall from x −3 to 0, its front at z 5.2, floor 2.8, railing 1 m; and
 * a module type, 14, 0.4 m by 0.8 m. */
const SMALL = {
  op: "addType",
  type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 },
} as const;

/** A place on the front of the balcony's railing, `up` metres above its floor. */
const FRONT = (x: number, up = 0.9): readonly [number, number, number] => [x, 2.8 + up, 5.2];

function railed(): ReturnType<typeof bench> {
  const benched = bench(balconied(SMALL));

  benched.editor.filter("module");

  return benched;
}

const modulesOf = (engine: ReturnType<typeof bench>["engine"]): number[] =>
  engine
    .elements()
    .filter(({ kind }) => kind === "module")
    .map(({ id }) => id);

test("in Select a click on a balcony's railing in Module picks its side", () => {
  const { editor } = railed();

  clickAt(editor, FRONT(-1.5));

  expect(editor.view.selection).toEqual([13]);
  expect(editor.view.inspected[0]).toMatchObject({ id: 13, kind: "railing", side: "front" });
});

test("in Select Fill face on the railing side hangs one row along it as one undo step", () => {
  const { editor, engine, calls } = railed();

  clickAt(editor, FRONT(-1.5));
  expect(editor.view.fill).toEqual({ clear: false, railing: true });

  calls.length = 0;
  editor.act("fillFace");

  expect(applied(calls)).toEqual([
    {
      op: "fillFace",
      face: 13,
      side: "front",
      rules: { gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
      orientation: "portrait",
    },
  ]);
  // 7 of 0.4 m and 2 cm apart along 3 m.
  expect(modulesOf(engine)).toHaveLength(7);
  expect(editor.view.fill).toEqual({ clear: true, railing: true });

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine)).toEqual([]);
});

test("in Lay row a press and drag on the selected railing side lays a row along it", () => {
  const { editor, engine, calls } = railed();

  clickAt(editor, FRONT(-1.5));
  key(editor, "p");

  expect(editor.view.mode).toBe("layRow");
  expect(editor.view.asks).toBeUndefined();

  calls.length = 0;
  aimedAt(editor, "down", FRONT(-2.5));
  aimedAt(editor, "move", FRONT(-2));
  aimedAt(editor, "up", FRONT(-2));

  expect(calls.find(({ name }) => name === "begin")?.args).toMatchObject([
    { op: "layRow", face: 13, side: "front" },
  ]);
  expect(modulesOf(engine).length).toBeGreaterThan(1);
});

test("in Select the field's inspector names the railing side it lies on", () => {
  const { editor, engine } = railed();

  clickAt(editor, FRONT(-1.5));
  editor.act("fillFace");
  editor.select(engine.elements().find(({ kind }) => kind === "moduleField")?.id ?? 0);

  expect(editor.view.lies).toEqual({ face: 13, side: "front", number: 1, modules: 7 });
});

test("in Resize a field on a railing shows no handles: it is one row along its side", () => {
  const { editor, engine } = railed();

  clickAt(editor, FRONT(-1.5));
  editor.act("fillFace");
  editor.select(engine.elements().find(({ kind }) => kind === "moduleField")?.id ?? 0);
  key(editor, "s");

  expect(editor.view.mode).toBe("resize");
  expect(editor.view.handles).toEqual([]);
});

test("in Select Save with a railing row its balcony no longer holds asks the store nothing", () => {
  const { editor, engine, asked } = railed();

  clickAt(editor, FRONT(-1.5));
  editor.act("fillFace");

  // The railing lowered to 0.5 m leaves the row's modules, 0.8 m tall, past its top.
  editor.enter({ id: 13, field: "railing", value: 0.5 });

  const unplaced = engine.unplaced();

  if (!Array.isArray(unplaced)) throw new TypeError("unplaced refused");

  editor.act("save");

  expect(unplaced.length).toBeGreaterThan(0);
  expect(asked).toHaveLength(0);
  expect(editor.view.unkept).toEqual({ problem: "layout.module-place", modules: unplaced });
});
