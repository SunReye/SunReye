/// <reference types="bun" />
// Rack fields and railing fields by finger (#993, ADR 31, ADR 35): a held press stands for the
// right click, so a level face's menu adds a rack field and a railing side's offers Fill face;
// Mehrfach picks several racked modules as it does roof ones; Lay row's drag lays along a side.
// Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { balconied } from "./balconies.harness.ts";
import { aimedAt, bench, clickAt, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { DATASHEET } from "./modules.harness.ts";
import { ON_FLAT, ON_RACK, RACKED, flat, racked } from "./racks.harness.ts";

const FINGER = { kind: "touch" } as const;

/** Long enough for a held press to be a long press, milliseconds. */
const HELD = 600;

/** A module type 0.4 m by 0.8 m for the balcony's railing, 14. */
const SMALL = {
  op: "addType",
  type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 },
} as const;

/** A place on the front of the balcony's railing, `up` metres above its floor. */
const FRONT = (x: number, up = 0.9): readonly [number, number, number] => [x, 2.8 + up, 5.2];

const menuOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.map(({ action }) => action) ?? [];

test("in Select a finger held on a level face in Module offers a rack field, which adds one picked", () => {
  const { editor, calls, later } = bench(flat());

  editor.filter("module");
  aimedAt(editor, "down", ON_FLAT, FINGER);
  later(HELD);

  expect(menuOf(editor)).toContain("add.rackField");

  calls.length = 0;
  editor.act("add.rackField", "menu");

  expect(applied(calls)).toMatchObject([
    { op: "add", object: { kind: "rackField" }, place: { part: RACKED.part, face: RACKED.face } },
  ]);
  expect(editor.view.selection).toEqual([RACKED.rack]);
});

test("in Select a finger held on a railing side in Module offers Fill face", () => {
  const { editor, calls, later } = bench(balconied(SMALL));

  editor.filter("module");
  aimedAt(editor, "down", FRONT(-1.5), FINGER);
  later(HELD);

  expect(menuOf(editor)).toContain("fillFace");

  calls.length = 0;
  editor.act("fillFace", "menu");

  expect(applied(calls)).toMatchObject([{ op: "fillFace", face: 13, side: "front" }]);
});

test("in Select with Mehrfach a tap adds a racked module and a second tap takes it out", () => {
  const { editor } = bench(racked());

  editor.filter("module");
  clickAt(editor, ON_RACK, FINGER);
  editor.act("multiple");

  expect(editor.view.selection).toHaveLength(1);

  clickAt(editor, [4.1, 3.2, 5.6], FINGER);

  expect(editor.view.selection).toHaveLength(2);

  clickAt(editor, ON_RACK, FINGER);

  expect(editor.view.selection).toHaveLength(1);
});

test("in Lay row a one-finger drag on the selected railing side lays a row along it", () => {
  const { editor, engine, calls } = bench(balconied(SMALL));

  editor.filter("module");
  clickAt(editor, FRONT(-1.5), FINGER);
  key(editor, "p");

  calls.length = 0;
  aimedAt(editor, "down", FRONT(-2.5), FINGER);
  aimedAt(editor, "move", FRONT(-2), FINGER);
  aimedAt(editor, "up", FRONT(-2), FINGER);

  expect(calls.find(({ name }) => name === "begin")?.args).toMatchObject([
    { op: "layRow", face: 13, side: "front" },
  ]);
  expect(engine.elements().filter(({ kind }) => kind === "module").length).toBeGreaterThan(1);
});
