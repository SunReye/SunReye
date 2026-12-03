/// <reference types="bun" />
// A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its row selects the
// string, lighting its modules, and opens its page; Back lets it go. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { clickAt, key } from "./editor.harness.ts";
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
