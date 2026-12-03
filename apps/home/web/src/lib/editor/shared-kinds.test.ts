/// <reference types="bun" />
// The values several objects of the other kinds share (#1026, ADR 35 *The inspector*): a roof
// face's setback, a module's orientation, a field's and a rack field's module type and
// orientation, a rack field's rows, tilt and spacing, a car place's colour. Each is typed once as
// one `set` of every id, one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's answers, read in place. */
import { expect, test } from "bun:test";
import type { Engine, Id, Operation } from "@sunreye/scene";
import type { Kind } from "../../../../../../packages/builder/src/editor/filter.ts";
import type { Inspected } from "../../../../../../packages/builder/src/editor/picking.ts";
import { sharedOf } from "../../../../../../packages/builder/src/editor/shared.ts";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { ON, THE, onLevel } from "./levels.harness.ts";
import { applied } from "./line.harness.ts";
import { racked } from "./racks.harness.ts";
import { A, B, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";

/** The objects `ids` as the inspector holds them, read from `engine`. */
function inspectedOf(engine: Engine, kind: Kind, ids: readonly Id[]): Inspected[] {
  return ids.map((id) => {
    const read = engine.read([id]);
    const values = "refused" in read ? undefined : read.derived.get(id);

    if (values === undefined) throw new TypeError(`no ${String(id)}`);

    return { id, kind, values };
  });
}

/** Every id the engine holds of `kind`, among the first hundred. */
function idsOf(engine: Engine, kind: Kind): Id[] {
  return Array.from({ length: 100 }, (_, at) => at + 1).filter((id) => {
    const read = engine.read([id]);

    return !("refused" in read) && read.derived.get(id)?.kind === kind;
  });
}

test("in Select several roof faces share their setback, typed once as one set of every id", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("level.modules");
  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });
  calls.length = 0;

  expect(editor.view.selection).toEqual([A.face, B.face]);
  expect(sharedOf(editor.view.inspected)).toMatchObject({
    kind: "face",
    setback: { mixed: false, value: 0.3 },
  });

  editor.enter({ ids: [A.face], property: "setback", value: 0.5 });

  expect(sharedOf(editor.view.inspected)).toMatchObject({ setback: { mixed: true } });

  calls.length = 0;
  editor.enter({ ids: [A.face, B.face], property: "setback", value: 0.4 });

  expect(applied(calls)).toEqual([
    { op: "set", ids: [A.face, B.face], property: "setback", value: 0.4 },
  ]);
  expect(sharedOf(editor.view.inspected)).toMatchObject({ setback: { value: 0.4 } });

  key(editor, "z", { ctrl: true });

  expect(sharedOf(editor.view.inspected)).toMatchObject({ setback: { mixed: true } });
});

test("in Select several modules shift-clicked share their orientation", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.module);
  clickAt(editor, [3.2, 4.5, 6.5], { held: { shift: true } });

  expect(editor.view.selection).toEqual([THE.module, THE.module + 1]);
  expect(sharedOf(editor.view.inspected)).toMatchObject({
    kind: "module",
    orientation: { mixed: false, value: "portrait" },
  });
});

test("in Select several fields share their module type and their new modules' orientation", () => {
  const { engine } = onLevel("modules");

  engine.apply({
    op: "layRow",
    face: 12,
    start: [2, 1.5],
    end: [2, 1.5],
    orientation: "landscape",
  });

  const fields = idsOf(engine, "moduleField");

  expect(fields).toHaveLength(2);
  expect(sharedOf(inspectedOf(engine, "moduleField", fields))).toMatchObject({
    kind: "moduleField",
    moduleType: { mixed: false },
    orientation: { mixed: true },
  });
});

test("in Select several rack fields share their type, orientation, rows, tilt and spacing", () => {
  const { engine } = bench(
    racked({ op: "add", object: { kind: "rackField" }, place: { ground: [20, 4] } }),
  );

  const racks = idsOf(engine, "rackField");

  expect(racks).toHaveLength(2);
  expect(sharedOf(inspectedOf(engine, "rackField", racks))).toMatchObject({
    kind: "rackField",
    moduleType: { mixed: false },
    orientation: { mixed: false, value: "portrait" },
    backToBack: { mixed: false, value: false },
    tilt: { mixed: false },
    spacing: { mixed: false },
  });

  engine.apply({ op: "set", ids: [racks[0]!], property: "tilt", value: 20 });

  expect(sharedOf(inspectedOf(engine, "rackField", racks))).toMatchObject({
    tilt: { mixed: true },
  });
});

/** A car place at `ground`, its car painted `colour` where given. */
const place = (ground: [number, number], colour?: string): Operation => ({
  op: "add",
  object: { kind: "carPlace", ...(colour !== undefined && { colour }) },
  place: { ground },
});

test("in Select several car places share their car's colour", () => {
  const { engine } = bench(documentOf(place([0, 0], "#a3221c"), place([5, 0])));
  const places = idsOf(engine, "carPlace");

  expect(places).toHaveLength(2);
  expect(sharedOf(inspectedOf(engine, "carPlace", places))).toMatchObject({
    kind: "carPlace",
    colour: { mixed: true },
  });

  engine.apply({ op: "set", ids: places, property: "colour", value: "#1f3f73" });

  expect(sharedOf(inspectedOf(engine, "carPlace", places))).toMatchObject({
    colour: { mixed: false, value: "#1f3f73" },
  });
});
