/// <reference types="bun" />
// The Wire mode (ADR 31, ADR 35 *Strings: Wire mode*, #960): Verdrahtung's mode on W, entered by
// opening the Strings level. A tap on a module adds it to the modules to wire or takes it out, a
// drag that starts on one selects those it crosses in that order; the selection is the page's, no
// undo step. A press anywhere else navigates. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, clickAt, key, named } from "./editor.harness.ts";
import { MIDDLES, onSouth, wiring } from "./wire.harness.ts";

const STEPS = new Set(["apply", "begin", "preview", "commit", "undo", "redo"]);

test("opening the Strings level enters Wire, and W chooses it again after Esc", () => {
  const { editor } = wiring();

  expect(editor.view.mode).toBe("wire");
  expect(editor.view.modes).toEqual(["select", "wire"]);

  key(editor, "escape");

  expect(editor.view.mode).toBe("select");
  expect(key(editor, "w")).toBe(true);
  expect(editor.view.mode).toBe("wire");

  // W is Verdrahtung's: Module has no Wire.
  editor.act("level.modules");

  expect(key(editor, "w")).toBe(false);
});

test("in Wire a tap on a module adds it to the modules to wire, and a second takes it out", () => {
  const { editor, calls } = wiring();

  clickAt(editor, onSouth(MIDDLES[16]));
  clickAt(editor, onSouth(MIDDLES[15]));

  expect(editor.view.toWire).toEqual([16, 15]);

  clickAt(editor, onSouth(MIDDLES[16]));

  expect(editor.view.toWire).toEqual([15]);
  // The page's own: nothing is selected for the inspector, and the engine took no step.
  expect(editor.view.selection).toEqual([]);
  expect(named(calls).filter((name) => STEPS.has(name))).toEqual([]);
});

test("in Wire a tap on the roof keeps the mode and the modules to wire", () => {
  const { editor } = wiring();

  clickAt(editor, onSouth(MIDDLES[15]));
  clickAt(editor, onSouth([8, 6.5]));
  clickAt(editor, [12, 0, 12]);

  expect(editor.view.mode).toBe("wire");
  expect(editor.view.toWire).toEqual([15]);
});

test("in Wire a drag that starts on a module selects the modules it crosses, in that order", () => {
  const { editor, calls } = wiring();

  clickAt(editor, onSouth(MIDDLES[18]));
  aimedAt(editor, "down", onSouth(MIDDLES[17]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));

  // The drag's own selection shows as it goes.
  expect(editor.view.toWire).toEqual([17, 16]);

  aimedAt(editor, "move", onSouth(MIDDLES[19]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "move", onSouth(MIDDLES[20]));
  aimedAt(editor, "up", onSouth(MIDDLES[20]));

  expect(editor.view.toWire).toEqual([17, 16, 19, 20]);
  expect(named(calls).filter((name) => STEPS.has(name))).toEqual([]);
});

test("in Wire a press that starts off a module navigates, and Esc drops the modules to wire", () => {
  const { editor } = wiring();
  const camera = editor.view.camera;

  clickAt(editor, onSouth(MIDDLES[15]));
  aimedAt(editor, "down", onSouth([8, 6.5]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "up", onSouth(MIDDLES[16]));

  expect(editor.view.camera).not.toEqual(camera);
  expect(editor.view.toWire).toEqual([15]);

  key(editor, "escape");

  expect(editor.view.toWire).toBeUndefined();
  expect(editor.view.mode).toBe("wire");

  key(editor, "escape");

  expect(editor.view.mode).toBe("select");
});

test("in Wire a finger's drag from a module selects, and a second finger puts it back", () => {
  const { editor } = wiring();
  const finger = { kind: "touch" } as const;

  clickAt(editor, onSouth(MIDDLES[18]), finger);
  aimedAt(editor, "down", onSouth(MIDDLES[15]), finger);
  aimedAt(editor, "move", onSouth(MIDDLES[16]), finger);

  expect(editor.view.toWire).toEqual([15, 16]);

  aimedAt(editor, "down", onSouth([8, 6.5]), { ...finger, id: 2 });

  expect(editor.view.toWire).toEqual([18]);
});

test("in Wire a finger held still opens the menu of the modules to wire, which stay", () => {
  const { editor, later } = wiring();
  const finger = { kind: "touch" } as const;

  clickAt(editor, onSouth(MIDDLES[15]), finger);
  aimedAt(editor, "down", onSouth(MIDDLES[16]), finger);
  later(500);

  expect(editor.view.menu?.items.map(({ action }) => action)).toEqual([
    "wire.new",
    "wire.unwire",
    "wire.drop",
  ]);

  // The held press was the menu's: lifted, it adds nothing.
  aimedAt(editor, "up", onSouth(MIDDLES[16]), finger);

  expect(editor.view.toWire).toEqual([15]);
});
