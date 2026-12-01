/// <reference types="bun" />
// A racked module as the editor reads it (#987, ADR 35 *Racks*): it lies on its rack field's face,
// for Wire, Lay row and the roof view alike, and takes a string of its rack's module type.
import { expect, test } from "bun:test";
import { faceUnder } from "../../../../../../packages/builder/src/editor/roof.ts";
import { restringOf } from "../../../../../../packages/builder/src/editor/shelled.ts";
import { facesOf } from "../../../../../../packages/builder/src/editor/strings.ts";
import { bench } from "./editor.harness.ts";
import { RACKED, racked } from "./racks.harness.ts";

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
    { face: RACKED.face, number: 1, modules: 2 },
  ]);
  expect(restringOf(engine, [one], elements)?.strings.map(({ name }) => name)).toEqual(["S1"]);
});
