/// <reference types="bun" />
// A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its row selects the
// string, lighting its modules, and opens its page; Back lets it go. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { subOf } from "../../../../../../packages/builder/src/editor/page-head.ts";
import { plusOf } from "../../../../../../packages/builder/src/editor/plus.ts";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { clickAt, key } from "./editor.harness.ts";
import { SOUTH } from "./modules.harness.ts";
import { MIDDLES, onSouth, wiring } from "./wire.harness.ts";

/** Strings level with string 21 "Süd" holding modules 16 and 15, back in Select. */
function strung(): ReturnType<typeof wiring> {
  const benched = wiring([{ op: "addString", name: "Süd" }]);

  clickAt(benched.editor, onSouth(MIDDLES[16]));
  clickAt(benched.editor, onSouth(MIDDLES[15]));
  benched.editor.act("wire.into.21");
  key(benched.editor, "escape");
  key(benched.editor, "escape");

  return benched;
}

test("in Select a string's row selects the string, outlines its modules and enters Wire", () => {
  const { editor } = strung();

  editor.select(21);

  expect(editor.view.selection).toEqual([21]);
  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["string"]);
  expect(editor.view.outline.selected.filter((id) => id === 15 || id === 16)).toEqual([15, 16]);
  expect(editor.view.mode).toBe("wire");
  expect(editor.view.wiring?.picked).toBe(21);
});

test("in Wire Back from a string's page lets the string go", () => {
  const { editor } = strung();

  editor.select(21);
  editor.act("back");

  expect(editor.view.selection).toEqual([]);
  expect(editor.view.wiring?.picked).toBeUndefined();
});

const INPUT = { maxCurrent: 16, minVoltage: 150, maxVoltage: 850, startVoltage: 180 };

const DEYE = [{ id: 1, name: "Deye", limits: { maxInputVoltage: 800, inputs: [INPUT, INPUT] } }];

test("in Wire a string's page reads its cold voltage against its input's maximum and its modules in order by roof face", () => {
  const { editor } = wiring(
    [
      { op: "addString", name: "Süd" },
      { op: "set", ids: [21], property: "device", value: 1 },
      { op: "set", ids: [21], property: "input", value: 1 },
    ],
    { devices: DEYE },
  );

  for (const at of [16, 15, 17] as const) clickAt(editor, onSouth(MIDDLES[at]));
  editor.act("wire.into.21");
  key(editor, "escape");
  editor.select(21);

  const page = editor.view.wiring?.page;

  expect(page?.id).toBe(21);
  expect(page?.maxVoltage).toBe(800);
  expect(Math.round(page?.coldVoltage ?? 0)).toBe(132);
  expect(page?.runs).toEqual([{ from: 1, to: 3, on: SOUTH, number: 1 }]);
});

test("in Wire a string's menu offers Delete, which deletes it in one undo step", () => {
  const { editor, engine } = strung();

  editor.select(21);
  editor.menu([10, 10]);

  expect(editor.view.menu?.items.map(({ action }) => action)).toEqual(["delete"]);

  editor.act("delete");

  expect(engine.elements().filter(({ kind }) => kind === "string")).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(engine.elements().filter(({ kind }) => kind === "string")).toHaveLength(1);
});

test("in Wire the Strings list's ＋ adds a string without modules, named by its number", () => {
  const { editor } = strung();

  expect(plusOf(editor.view)).toEqual([
    { items: [{ entry: { addString: "String 2" }, label: "String ohne Module" }] },
  ]);
});

test("in Wire a string's page is headed by its name under Strings, with its module count", () => {
  const { editor } = strung();

  editor.select(21);

  expect(titlesOf(editor.view)).toEqual({ title: "Süd", back: "Strings" });
  expect(subOf(editor.view)).toBe("2 Module");
});
