/// <reference types="bun" />
// The Wire mode (ADR 31, ADR 35 *Strings: Wire mode*, #960): Verdrahtung's mode on W, entered by
// opening the Strings level. A tap on a module adds it to the modules to wire or takes it out, a
// drag that starts on one selects those it crosses in that order; the selection is the page's, no
// undo step. A press anywhere else navigates. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimedAt, clickAt, doubleClickAt, key, named } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { microInverterTyped } from "./modules.harness.ts";
import { MIDDLES, modulesOf, onSouth, wiring } from "./wire.harness.ts";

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

test("in Wire a drag across modules in no string wires them, in the order crossed, into a new string as it is let go, one undo step", () => {
  const { editor, engine, calls } = wiring();

  clickAt(editor, onSouth(MIDDLES[18]));
  aimedAt(editor, "down", onSouth(MIDDLES[17]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));

  // What the drag crossed shows as it goes, and nothing is wired yet.
  expect(editor.view.toWire).toEqual([17, 16]);
  expect(named(calls).filter((name) => STEPS.has(name))).toEqual([]);

  aimedAt(editor, "move", onSouth(MIDDLES[19]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "move", onSouth(MIDDLES[20]));
  aimedAt(editor, "up", onSouth(MIDDLES[20]));

  expect(applied(calls)).toEqual([{ op: "wire", ids: [17, 16, 19, 20], into: "new" }]);
  expect(modulesOf(engine, 21)).toEqual([17, 16, 19, 20]);
  // The bar names the string made; nothing is left to wire.
  expect(editor.view.made).toBe(21);
  expect(editor.view.toWire).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(modulesOf(engine, 21)).toBeUndefined();
  expect(editor.view.made).toBeUndefined();
});

test("in Wire a drag begun on a string's last module extends that string, passing over a wired module", () => {
  // String 21 holds 15 and 16; 19 is in string 22.
  const { editor, engine, calls } = wiring([
    { op: "wire", ids: [15, 16], into: "new" },
    { op: "wire", ids: [19], into: "new" },
  ]);

  aimedAt(editor, "down", onSouth(MIDDLES[16]));
  aimedAt(editor, "move", onSouth(MIDDLES[17]));
  aimedAt(editor, "move", onSouth(MIDDLES[19]));
  aimedAt(editor, "move", onSouth(MIDDLES[20]));
  aimedAt(editor, "up", onSouth(MIDDLES[20]));

  expect(applied(calls)).toEqual([{ op: "wire", ids: [17, 20], into: 21 }]);
  expect(modulesOf(engine, 21)).toEqual([15, 16, 17, 20]);
  expect(modulesOf(engine, 22)).toEqual([19]);
  expect(editor.view.made).toBe(21);
});

test("in Wire a drag begun on a wired module not its string's last wires nothing and names its string", () => {
  const { editor, calls } = wiring([{ op: "wire", ids: [15, 16], into: "new" }]);

  aimedAt(editor, "down", onSouth(MIDDLES[15]));
  aimedAt(editor, "move", onSouth(MIDDLES[17]));
  aimedAt(editor, "up", onSouth(MIDDLES[17]));

  expect(named(calls).filter((name) => STEPS.has(name))).toEqual([]);
  expect(editor.view.named).toBe(21);
  expect(editor.view.toWire).toBeUndefined();
});

test("in Wire a drag across micro-inverters' modules wires them into a new AC circuit", () => {
  // Micro-inverters 22 to 24 under modules 15 to 17.
  const { editor, engine } = wiring([
    microInverterTyped("M1"),
    { op: "attach", ids: [15, 16, 17], type: 21 },
  ]);

  aimedAt(editor, "down", onSouth(MIDDLES[17]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "up", onSouth(MIDDLES[16]));

  const made = editor.view.made ?? 0;
  const reading = engine.read([made]);
  const circuit = "refused" in reading ? undefined : reading.derived.get(made);

  expect(circuit?.kind).toBe("acCircuit");
  expect(circuit?.kind === "acCircuit" ? circuit.microInverters : []).toHaveLength(2);
});

test("in Wire a string drawn takes the first free input of the first inverter, and the bar puts it on another", () => {
  const input = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

  const devices = [
    { id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [input, input] } },
  ];

  const { editor, engine, calls } = wiring([], { devices });

  aimedAt(editor, "down", onSouth(MIDDLES[15]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "up", onSouth(MIDDLES[16]));

  const string = () => {
    const reading = engine.read([21]);
    const value = "refused" in reading ? undefined : reading.derived.get(21);

    return value?.kind === "string" ? [value.device, value.input] : undefined;
  };

  expect(string()).toEqual([1, 1]);

  calls.length = 0;
  editor.act("wire.input.1.2");

  expect(applied(calls)).toEqual([{ op: "set", ids: [21], property: "input", value: 2 }]);
  expect(string()).toEqual([1, 2]);
  // The bar still names it.
  expect(editor.view.made).toBe(21);
});

test("in Wire the bar forgets the string a drag made once the toolbar wires another", () => {
  const { editor } = wiring();

  aimedAt(editor, "down", onSouth(MIDDLES[15]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "up", onSouth(MIDDLES[16]));

  expect(editor.view.made).toBe(21);

  editor.act("wire.unwired");
  editor.act("wire.new");

  expect(editor.view.made).toBeUndefined();
});

test("in Wire a drag that crosses only the module it began on gathers it, as a tap does", () => {
  const { editor, calls } = wiring();

  aimedAt(editor, "down", onSouth(MIDDLES[15]));
  aimedAt(editor, "move", onSouth([2.3, 6.5]));
  aimedAt(editor, "up", onSouth([2.3, 6.5]));

  expect(named(calls).filter((name) => STEPS.has(name))).toEqual([]);
  expect(editor.view.toWire).toEqual([15]);
});

test("in Wire a string drawn with every input taken is on none, and the status line warns", () => {
  const input = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

  const devices = [{ id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [input] } }];

  // String 21 on input 1, the only one.
  const { editor, engine } = wiring(
    [
      { op: "wire", ids: [18], into: "new" },
      { op: "set", ids: [21], property: "device", value: 1 },
      { op: "set", ids: [21], property: "input", value: 1 },
    ],
    { devices },
  );

  aimedAt(editor, "down", onSouth(MIDDLES[15]));
  aimedAt(editor, "move", onSouth(MIDDLES[16]));
  aimedAt(editor, "up", onSouth(MIDDLES[16]));

  const reading = engine.read([22]);
  const made = "refused" in reading ? undefined : reading.derived.get(22);

  expect(made?.kind === "string" ? [made.device, made.input] : "none").toEqual([
    undefined,
    undefined,
  ]);
  expect(editor.view.warnings).toEqual([{ code: "no_free_input", ids: [22] }]);
});

test("a roof view opened on the Modules level stays as the Strings level enters Wire", () => {
  const { editor } = wiring();

  editor.act("level.modules");
  doubleClickAt(editor, onSouth([8, 6.5]));

  expect(Object.values(editor.view.cameras).map(({ kind }) => kind)).toEqual(["roof"]);

  editor.act("level.strings");

  expect(editor.view.mode).toBe("wire");
  expect(Object.values(editor.view.cameras).map(({ kind }) => kind)).toEqual(["roof"]);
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
