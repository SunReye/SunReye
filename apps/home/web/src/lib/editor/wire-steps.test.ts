/// <reference types="bun" />
// Wiring the modules to wire (ADR 35 *Wiring a selection*, *Auto-stringing*, #960): the menu and
// the toolbar wire them into a string or a new one, unwire them or drop them, each one undo
// step; the Strings level counts the modules in no string and selects them, and offers
// auto-stringing for a face that holds some. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { aimedAt, clickAt, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { SOUTH } from "./modules.harness.ts";
import { MIDDLES, modulesOf, onSouth, wiring } from "./wire.harness.ts";

const SUED: Operation = { op: "addString", name: "Süd" };
const OST: Operation = { op: "addString", name: "Ost" };

/** Wire with modules 16 and 15 to wire, in that order, over strings 21 "Süd" and 22 "Ost". */
function selected(more: readonly Operation[] = [SUED, OST]): ReturnType<typeof wiring> {
  const benched = wiring(more);

  clickAt(benched.editor, onSouth(MIDDLES[16]));
  clickAt(benched.editor, onSouth(MIDDLES[15]));

  return benched;
}

test("in Wire the modules to wire go into a new string in their order, one undo step", () => {
  const { editor, engine, calls } = selected([]);

  editor.act("wire.new");

  expect(applied(calls)).toEqual([{ op: "wire", ids: [16, 15], into: "new" }]);
  expect(modulesOf(engine, 21)).toEqual([16, 15]);
  // Wired, they are to wire no more.
  expect(editor.view.toWire).toBeUndefined();
  expect(editor.view.mode).toBe("wire");

  key(editor, "z", { ctrl: true });

  expect(editor.view.wiring?.strings).toEqual([]);
});

test("in Wire the modules to wire go into a string chosen, and are unwired again", () => {
  const { editor, engine, calls } = selected();

  editor.act("wire.into.22");

  expect(modulesOf(engine, 22)).toEqual([16, 15]);

  clickAt(editor, onSouth(MIDDLES[16]));
  calls.length = 0;
  editor.act("wire.unwire");

  expect(applied(calls)).toEqual([{ op: "unwire", ids: [16] }]);
  expect(modulesOf(engine, 22)).toEqual([15]);
  expect(editor.view.toWire).toBeUndefined();
});

test("in Wire Enter wires the modules into the string the menu lights: the one picked, else the first, else a new one", () => {
  const picked = selected();

  picked.editor.select(22);
  key(picked.editor, "enter");

  expect(modulesOf(picked.engine, 22)).toEqual([16, 15]);

  const first = selected();

  key(first.editor, "enter");

  expect(modulesOf(first.engine, 21)).toEqual([16, 15]);

  const none = selected([]);

  key(none.editor, "enter");

  expect(modulesOf(none.engine, 21)).toEqual([16, 15]);
});

test("in Wire Enter with no modules to wire does nothing", () => {
  const { editor, calls } = wiring([SUED]);

  calls.length = 0;
  key(editor, "enter");

  expect(applied(calls)).toEqual([]);
});

test("in Wire the menu offers the string picked first, the others, a new one, unwiring and dropping", () => {
  const { editor } = selected();

  // The row of "Ost" clicked picks it.
  editor.select(22);

  expect(editor.view.wiring?.picked).toBe(22);
  expect(editor.view.toWire).toEqual([16, 15]);

  aimedAt(editor, "down", onSouth(MIDDLES[18]), { button: 2 });
  aimedAt(editor, "up", onSouth(MIDDLES[18]), { button: 2 });

  expect(editor.view.menu?.items).toEqual([
    { action: "wire.into.22", name: "Ost", enter: true },
    { action: "wire.into.21", name: "Süd" },
    { action: "wire.new" },
    { action: "wire.unwire" },
    { action: "wire.drop" },
  ]);
  // The right click selected nothing in their place.
  expect(editor.view.toWire).toEqual([16, 15]);

  editor.act("wire.drop", "menu");

  expect(editor.view.toWire).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();

  // Clicked again, its row lets the string go.
  editor.select(22);

  expect(editor.view.wiring?.picked).toBeUndefined();
});

test("in Select a string's row clicked picks it and enters Wire", () => {
  const { editor } = wiring([SUED]);

  key(editor, "escape");
  editor.select(21);

  expect(editor.view.mode).toBe("wire");
  expect(editor.view.wiring?.picked).toBe(21);
});

test("in Wire modules of a second module type are refused whole, and stay to wire", () => {
  const { editor, engine } = wiring([
    { op: "addType", type: { kind: "module", ...OTHER } },
    { op: "layRow", face: 12, start: [5, 1.5], end: [5, 1.5] },
    { op: "set", ids: [22], property: "moduleType", value: 21 },
  ]);

  clickAt(editor, onSouth(MIDDLES[15]));
  // Module 23 on the north face is of the other type.
  editor.act("wire.unwired");

  expect(editor.view.toWire).toEqual([15, 16, 17, 18, 19, 20, 23]);

  editor.act("wire.new");

  expect(editor.view.refused).toEqual({ code: "mixed_module_type", ids: [23] });
  expect(editor.view.toWire).toHaveLength(7);
  expect(engine.elements().filter(({ kind }) => kind === "string")).toEqual([]);
});

test("in Wire the Strings level counts the modules in no string, and selecting them takes them all", () => {
  const { editor } = selected([SUED]);

  editor.act("wire.into.21");

  expect(editor.view.wiring?.unwired).toEqual([17, 18, 19, 20]);

  // From Select too: it enters Wire.
  key(editor, "escape");
  key(editor, "escape");
  editor.act("wire.unwired");

  expect(editor.view.mode).toBe("wire");
  expect(editor.view.toWire).toEqual([17, 18, 19, 20]);
});

test("in Wire auto-stringing is offered for a face holding modules in no string, one undo step", () => {
  const { editor, engine, calls } = selected([SUED]);

  editor.act("wire.into.21");

  expect(editor.view.wiring?.unwiredFaces).toEqual([{ on: SOUTH, number: 1, modules: 4 }]);

  calls.length = 0;
  editor.act(`wire.auto.${SOUTH}`);

  expect(applied(calls)).toEqual([{ op: "autoString", face: SOUTH }]);
  // The serpentine passes the wired modules by: 17, then the row over it back from the right.
  expect(modulesOf(engine, 22)).toEqual([17, 20, 19, 18]);
  expect(editor.view.wiring?.unwiredFaces).toEqual([]);
  expect(editor.view.wiring?.unwired).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.wiring?.unwired).toEqual([17, 18, 19, 20]);
});

test("in Wire a roof face's menu offers auto-stringing while it holds modules in no string", () => {
  const { editor, engine } = wiring();

  // On a module of the face, and beside them on the roof.
  for (const place of [MIDDLES[16], [8, 6.5]] as const) {
    aimedAt(editor, "down", onSouth(place), { button: 2 });
    aimedAt(editor, "up", onSouth(place), { button: 2 });

    expect(editor.view.menu?.items.map(({ action }) => action)).toContain(`wire.auto.${SOUTH}`);

    key(editor, "escape");
  }

  aimedAt(editor, "down", onSouth([8, 6.5]), { button: 2 });
  aimedAt(editor, "up", onSouth([8, 6.5]), { button: 2 });
  editor.act(`wire.auto.${SOUTH}`, "menu");

  expect(modulesOf(engine, 21)).toEqual([15, 16, 17, 20, 19, 18]);

  aimedAt(editor, "down", onSouth([8, 6.5]), { button: 2 });
  aimedAt(editor, "up", onSouth([8, 6.5]), { button: 2 });

  expect(editor.view.menu?.items.map(({ action }) => action) ?? []).not.toContain(
    `wire.auto.${SOUTH}`,
  );
});

test("in Wire the modules auto-stringing leaves in no string stay to wire, with the reason", () => {
  // One input whose window takes four of the module in series and whose current carries one string.
  const input = { maxCurrent: 16, minVoltage: 50, maxVoltage: 150, startVoltage: 60 };

  const { editor, engine } = wiring([], {
    devices: [{ id: 8, name: "Deye", limits: { maxInputVoltage: 1000, inputs: [input] } }],
  });

  editor.act(`wire.auto.${SOUTH}`);

  expect(modulesOf(engine, 21)).toEqual([15, 16, 17, 20]);
  expect(editor.view.warnings).toEqual([{ code: "no_equal_cut", ids: [19, 18] }]);
  expect(editor.view.toWire).toEqual([19, 18]);
  expect(editor.view.wiring?.inverters[0]?.inputs[0]?.strings.map(({ id }) => id)).toEqual([21]);

  // No input is free now: refused, and they stay to wire.
  editor.act(`wire.auto.${SOUTH}`);

  expect(editor.view.refused).toEqual({ code: "no_free_input", ids: [SOUTH] });
  expect(editor.view.toWire).toEqual([19, 18]);
});

const OTHER = {
  name: "Other 440",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
};
