/// <reference types="bun" />
// A racked module as the editor reads it (#987, ADR 35 *Racks*): it lies on its rack field's face,
// for Wire, Lay row and the roof view alike, and takes a string of its rack's module type.
import { expect, test } from "bun:test";
import { faceUnder } from "../../../../../../packages/builder/src/editor/roof.ts";
import { restringOf } from "../../../../../../packages/builder/src/editor/shelled.ts";
import { facesOf } from "../../../../../../packages/builder/src/editor/face-counts.ts";
import { aimedAt, bench, clickAt } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ON_RACK, RACKED, racked } from "./racks.harness.ts";
import { modulesOf } from "./wire.harness.ts";

test("a racked module lies on its rack field's face and takes a string of its rack's type", () => {
  // String 22 holds module 15, so takes its type alone.
  const { engine } = bench(
    racked({ op: "addString", name: "S1" }, { op: "wire", ids: [RACKED.module + 1], into: 22 }),
  );

  const elements = engine.elements();
  const reading = engine.read([RACKED.module]);
  const values = "refused" in reading ? undefined : reading.derived.get(RACKED.module);

  const one = { id: RACKED.module, kind: "module" as const, ...(values && { values }) };

  expect(faceUnder(engine, RACKED.module)).toBe(RACKED.face);
  expect(facesOf(engine, elements, [RACKED.module, RACKED.module + 1])).toEqual([
    { on: RACKED.face, number: 1, modules: 2 },
  ]);
  expect(restringOf(engine, [one], elements)?.strings.map(({ name }) => name)).toEqual(["S1"]);
});

/** The Strings level opened on the usual rack field. */
function racking(): ReturnType<typeof bench> {
  const benched = bench(racked());

  benched.editor.act("level.strings");
  benched.calls.length = 0;

  return benched;
}

test("in Wire the modules of a rack field in no string are counted under it, and it is auto-strung by its own id", () => {
  const { editor, engine, calls } = racking();

  expect(editor.view.wiring?.unwired).toEqual([14, 15, 16, 17, 18, 19, 20, 21]);
  expect(editor.view.wiring?.unwiredFaces).toEqual([
    { on: RACKED.rack, rackField: true, number: 1, modules: 8 },
  ]);

  editor.act(`wire.auto.${RACKED.rack}`);

  expect(applied(calls)).toEqual([{ op: "autoString", face: RACKED.rack }]);
  // The front row from the left, the row behind it back from the right.
  expect(modulesOf(engine, 22)).toEqual([14, 15, 16, 17, 21, 20, 19, 18]);
  expect(editor.view.wiring?.unwiredFaces).toEqual([]);
});

test("in Wire a rack module's menu offers auto-stringing its rack field, not its face", () => {
  const { editor } = racking();

  aimedAt(editor, "down", ON_RACK, { button: 2 });
  aimedAt(editor, "up", ON_RACK, { button: 2 });

  const actions = editor.view.menu?.items.map(({ action }) => action) ?? [];

  expect(actions).toContain(`wire.auto.${RACKED.rack}`);
  expect(actions).not.toContain(`wire.auto.${RACKED.face}`);
});

test("in Wire the taps on racked modules pick them in order, and wire them into a new string", () => {
  const { editor, engine } = racking();
  const [x, y, z] = ON_RACK;

  // The front row's first module, then its neighbour, one module and its gap along.
  clickAt(editor, [x + 1.154, y, z]);
  clickAt(editor, ON_RACK);

  expect(editor.view.toWire).toEqual([15, 14]);

  editor.act("wire.new");

  expect(modulesOf(engine, 22)).toEqual([15, 14]);
  // The order line and the Strings level read the string's modules as any string's.
  expect(editor.view.wiring?.strings.map(({ values }) => values.modules)).toEqual([[15, 14]]);
  expect(editor.view.wiring?.unwired).toEqual([16, 17, 18, 19, 20, 21]);
  expect(editor.view.wiring?.unwiredFaces).toEqual([
    { on: RACKED.rack, rackField: true, number: 1, modules: 6 },
  ]);
});
