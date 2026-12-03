/// <reference types="bun" />
// Each MPPT input's correction and 30-day residual in the Strings group (ADR 17, ADR 35 *Time
// slider*, #1003): read as stored, the factor at the plant-local month and hour, beside the
// input's strings. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, documentOf } from "./editor.harness.ts";
import { TYPED } from "./modules.harness.ts";

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };
const DEVICES = [{ id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [INPUT, INPUT] } }];

/** Input 1 learned 0.9 at noon and 1.1 at one in June, and measured 41 of a modelled 44 kWh;
 * input 2 learned nothing yet. */
const CORRECTIONS = [
  {
    device: 1,
    input: 1,
    factors: [
      { month: 6, hour: 12, factor: 0.9 },
      { month: 6, hour: 13, factor: 1.1 },
    ],
    recent: { measured: 41, modelled: 44 },
  },
  { device: 1, input: 2, factors: [], recent: null },
];

/** 12:30 in Berlin on 2026-06-21. */
const NOON = Date.UTC(2026, 5, 21, 10, 30);

test("in Select the Strings level shows each input's stored correction at the plant-local hour and its last 30 days", () => {
  const { editor } = bench(documentOf(TYPED), {
    devices: DEVICES,
    corrections: CORRECTIONS,
    zone: "Europe/Berlin",
    at: NOON,
  });

  editor.act("level.strings");

  const inputs = editor.view.wiring?.inverters[0]?.inputs;

  expect(inputs?.map(({ input, correction }) => [input, correction])).toEqual([
    [1, { factor: 0.9, recent: { measured: 41, modelled: 44 } }],
    [2, { factor: 1 }],
  ]);
});

test("in Select an input the host stores no correction for shows none", () => {
  const { editor } = bench(documentOf(TYPED), { devices: DEVICES, at: NOON });

  editor.act("level.strings");

  expect(editor.view.wiring?.inverters[0]?.inputs.map(({ correction }) => correction)).toEqual([
    undefined,
    undefined,
  ]);
});

test("in Select the correction follows the plant's hour as the clock moves on", () => {
  const { editor, later } = bench(documentOf(TYPED), {
    devices: DEVICES,
    corrections: CORRECTIONS,
    zone: "Europe/Berlin",
    at: NOON,
  });

  editor.act("level.strings");
  later(3_600_000);

  expect(editor.view.wiring?.inverters[0]?.inputs[0]?.correction?.factor).toBe(1.1);
});

test("in Select the Ertrag level carries each input's stored correction at the plant-local hour, and reads the strings", () => {
  const { editor, later } = bench(documentOf(TYPED), {
    devices: DEVICES,
    corrections: CORRECTIONS,
    zone: "Europe/Berlin",
    at: NOON,
  });

  editor.act("level.ertrag");

  expect(editor.view.learned).toEqual([
    { device: 1, input: 1, factor: 0.9 },
    { device: 1, input: 2, factor: 1 },
  ]);
  expect(editor.view.wiring).toBeDefined();

  later(3_600_000);

  expect(editor.view.learned?.[0]?.factor).toBe(1.1);
});

test("in Select no other level carries the learned corrections", () => {
  const { editor } = bench(documentOf(TYPED), {
    devices: DEVICES,
    corrections: CORRECTIONS,
    at: NOON,
  });

  expect(editor.view.learned).toBeUndefined();
});
