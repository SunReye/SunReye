/// <reference types="bun" />
// An AC circuit's page (ADR 35 *The Strings level*, #1027): as a string's, its row selects the
// circuit, lighting its micro-inverters, and opens its page; nothing unfolds in the list; its
// deletion is in its menu. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { key } from "./editor.harness.ts";
import { microInverterTyped } from "./modules.harness.ts";
import { wiring } from "./wire.harness.ts";

/** Micro-inverters 22, 23 and 24 on modules 15, 16 and 17, 24 and 22 wired into circuit 25 "Garage". */
const GARAGE: readonly Operation[] = [
  microInverterTyped("M1"),
  { op: "attach", ids: [15, 16, 17], type: 21 },
  { op: "addAcCircuit", name: "Garage" },
  { op: "wire", ids: [24, 22], into: 25 },
];

test("in Select a circuit's row selects the circuit, outlines the modules under its micro-inverters and heads its page", () => {
  const { editor } = wiring(GARAGE);

  editor.select(25);

  expect(editor.view.selection).toEqual([25]);
  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["acCircuit"]);
  // The modules under its micro-inverters 24 and 22.
  expect(editor.view.outline.selected).toEqual([15, 17]);
  expect(editor.view.wiring?.picked).toBe(25);
  expect(titlesOf(editor.view)).toEqual({ title: "Garage", back: "Strings" });
});

test("in Wire Back from a circuit's page lets the circuit go", () => {
  const { editor } = wiring(GARAGE);

  editor.select(25);
  editor.act("back");

  expect(editor.view.selection).toEqual([]);
  expect(editor.view.wiring?.picked).toBeUndefined();
});

test("in Wire a circuit's menu offers Delete, which deletes it in one undo step", () => {
  const { editor, engine } = wiring(GARAGE);
  const circuits = () => engine.elements().filter(({ kind }) => kind === "acCircuit");

  editor.select(25);
  editor.menu([10, 10]);

  expect(editor.view.menu?.items.map(({ action }) => action)).toEqual(["delete"]);

  editor.act("delete");

  expect(circuits()).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(circuits()).toHaveLength(1);
});
