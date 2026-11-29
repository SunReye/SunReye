/// <reference types="bun" />
// The Strings level (ADR 34, ADR 35 *The Strings group*, #959): each inverter the host hands, its
// inputs from its type or its profile, 1 to 16 where neither lists any, and under each input its
// strings; a string on no input under "ohne Eingang". It is the layout form: a string is added,
// set and deleted, each as one undo step. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { keyed } from "../../../../../../packages/builder/src/editor/key.ts";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";
import { bench, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { TYPED } from "./modules.harness.ts";

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

/** Two inverters: one whose profile lists two inputs, one whose lists none. */
const DEVICES = [
  { id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [INPUT, INPUT] } },
  { id: 2, name: "Balkon" },
];

const wiringOf = (wiring: Wiring | undefined) => ({
  inverters: wiring?.inverters.map(({ device, name, inputs }) => ({
    device,
    name,
    inputs: inputs.map(({ input, strings }) => [input, strings.map(({ values }) => values.name)]),
  })),
  unwired: wiring?.unwired.map(({ values }) => values.name),
});

test("in Select the Strings level lists each inverter's inputs and a new string under no input, one undo step", () => {
  const { editor, calls } = bench(documentOf(TYPED), { devices: DEVICES });

  editor.act("level.strings");
  editor.enter({ addString: "Süd" });

  expect(applied(calls)).toEqual([{ op: "addString", name: "Süd" }]);
  expect(wiringOf(editor.view.wiring)).toEqual({
    inverters: [
      {
        device: 1,
        name: "Deye",
        inputs: [
          [1, []],
          [2, []],
        ],
      },
      {
        device: 2,
        name: "Balkon",
        inputs: Array.from({ length: 16 }, (_, at) => [at + 1, []]),
      },
    ],
    unwired: ["Süd"],
  });

  key(editor, "z", { ctrl: true });

  expect(editor.view.wiring?.strings).toEqual([]);
});

test("in Select a string set on an inverter's input lists under it with its colour and typed count", () => {
  const { editor } = bench(documentOf(TYPED), { devices: DEVICES });

  editor.act("level.strings");
  editor.enter({ addString: "Süd" });

  const id = editor.view.wiring?.strings[0]?.id ?? 0;

  editor.enter({ ids: [id], property: "device", value: 1 });
  editor.enter({ ids: [id], property: "input", value: 2 });
  editor.enter({ ids: [id], property: "count", value: 16 });

  const [inverter] = editor.view.wiring?.inverters ?? [];

  expect(inverter?.inputs[1]?.strings).toEqual([
    {
      id,
      colour: "var(--chart-1)",
      count: 16,
      values: { kind: "string", name: "Süd", device: 1, input: 2, loss: 0, count: 16, modules: [] },
    },
  ]);
  expect(editor.view.wiring?.unwired).toEqual([]);
  expect(editor.view.wiring?.types).toEqual([{ id: 1, name: "AIKO-A440-MAH54Db" }]);
});

test("in Select a string is deleted from the Strings level as one undo step", () => {
  const { editor, calls } = bench(documentOf({ op: "addString", name: "Süd" }), {
    devices: DEVICES,
  });

  editor.act("level.strings");
  calls.length = 0;
  editor.enter({ deleteString: 1 });

  expect(applied(calls)).toEqual([{ op: "delete", ids: [1] }]);
  expect(editor.view.wiring?.strings).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.wiring?.strings.map(({ id }) => id)).toEqual([1]);
});

test("in Select an inverter's type in the document gives its inputs before its profile", () => {
  const typed = {
    maker: "Maker",
    model: "X3",
    maxInputVoltage: 1000,
    acRating: 6000,
    efficiency: 97.5,
    inputs: [INPUT, INPUT, INPUT],
  };

  const document = JSON.stringify({
    version: 1,
    nextId: 1,
    key: "k",
    scene: { buildings: [], inverterTypes: { "1": typed } },
  });

  const { editor } = bench(document, { devices: DEVICES });

  editor.act("level.strings");

  expect(editor.view.wiring?.devices).toEqual([
    { id: 1, name: "Deye", inputs: 3 },
    { id: 2, name: "Balkon", inputs: 16 },
  ]);
});

test("a document first made is an empty one of the key its host gives", () => {
  expect(JSON.parse(keyed(undefined, () => "k"))).toEqual({
    version: 1,
    nextId: 1,
    key: "k",
    scene: { buildings: [] },
  });
  expect(keyed('{"version":1,"key":"kept"}', () => "k")).toBe('{"version":1,"key":"kept"}');
});
