/// <reference types="bun" />
// A module's string on its inspector page (ADR 35 *Modules*, #960): changed to none, another
// string of its module type or a new one, each one undo step, without the Wire mode. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { MIDDLES, modulesOf, onSouth, ROWS } from "./wire.harness.ts";

/** Module, with module 15 picked, over strings 21 "Süd" and 22 "Nord", and module type 23. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(
    documentOf(
      ...ROWS,
      { op: "addString", name: "Süd" },
      { op: "addString", name: "Nord" },
      { op: "addType", type: { kind: "module", ...OTHER } },
    ),
  );

  benched.editor.act("level.modules");
  clickAt(benched.editor, onSouth(MIDDLES[15]));
  benched.calls.length = 0;

  return benched;
}

test("in Select a module's page offers the strings it may join and wires it into one chosen", () => {
  const { editor, engine, calls } = picked();

  expect(editor.view.restring).toEqual({
    strings: [
      { id: 21, name: "Süd" },
      { id: 22, name: "Nord" },
    ],
  });

  editor.enter({ wire: [15], into: 22 });

  expect(applied(calls)).toEqual([{ op: "wire", ids: [15], into: 22 }]);
  expect(editor.view.restring?.string).toBe(22);

  editor.enter({ wire: [15], into: "new" });

  expect(modulesOf(engine, 24)).toEqual([15]);
  expect(editor.view.restring?.string).toBe(24);

  editor.enter({ unwire: [15] });

  expect(editor.view.restring?.string).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(editor.view.restring?.string).toBe(24);
});

test("in Select a module's page offers no string of another module type", () => {
  const { editor } = picked();

  const offered = (): readonly number[] | undefined =>
    editor.view.restring?.strings.map(({ id }) => id);

  // "Süd" typed of the other type refuses module 15 (ADR 35).
  editor.enter({ ids: [21], property: "moduleType", value: 23 });

  expect(offered()).toEqual([22]);

  editor.enter({ wire: [16], into: 22 });
  editor.enter({ ids: [14], property: "moduleType", value: 23 });

  // Module 15 is of type 23 now, as "Nord" is with its field.
  expect(offered()).toEqual([21, 22]);

  clickAt(editor, [12, 0, 12]);

  expect(editor.view.restring).toBeUndefined();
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

test("in Select a module's page says its place in its string, from the string's wiring order", () => {
  const { editor } = picked();

  expect(editor.view.restring?.place).toBeUndefined();

  editor.enter({ wire: [16], into: 22 });
  editor.enter({ wire: [15], into: 22 });

  expect(editor.view.restring?.place).toEqual({ at: 2, of: 2 });

  editor.enter({ wire: [17], into: 22 });

  expect(editor.view.restring?.place).toEqual({ at: 2, of: 3 });
});
