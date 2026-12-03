/// <reference types="bun" />
// An empty list says what goes there and offers its one way to add (ADR 35 *An empty list*,
// #1028); the templates stay the Buildings list's. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, documentOf } from "./editor.harness.ts";
import { TYPED } from "./modules.harness.ts";
import { twoHouses } from "./selecting.harness.ts";
import { emptyOf } from "../../../../../../packages/builder/src/editor/empty-list.ts";

test("in Select an empty scene's Buildings list is the templates; once declined it offers to draw", () => {
  const { editor } = bench();

  expect(editor.view.templates).toBe(true);
  expect(emptyOf(editor.view)).toBeUndefined();

  editor.act("empty");

  expect(emptyOf(editor.view)?.add?.action).toBe("rectangle");
  expect(emptyOf(editor.view)?.text).not.toBe("");
});

test("in Select each level's empty list names what goes there and its one way to add", () => {
  const { editor } = bench();

  editor.act("empty");

  const added = (level: "surroundings" | "modules" | "strings") => {
    editor.act(`level.${level}`);

    return emptyOf(editor.view)?.add?.action;
  };

  expect(added("surroundings")).toBe("add.groundSurface");
  expect(added("modules")).toBe("layRow");
  expect(added("strings")).toBe("wire");
});

test("in Select a level that holds something, and Ertrag, say nothing is missing", () => {
  const { editor } = bench(twoHouses());

  expect(emptyOf(editor.view)).toBeUndefined();

  editor.act("level.equipment");

  expect(emptyOf(editor.view)).toBeUndefined();

  editor.act("level.ertrag");

  expect(emptyOf(editor.view)).toBeUndefined();
});

test("in Select a Strings level that holds a string is not empty", () => {
  const { editor } = bench(documentOf(TYPED));

  editor.act("level.strings");

  expect(emptyOf(editor.view)?.add?.action).toBe("wire");

  editor.enter({ addString: "Süd" });

  expect(emptyOf(editor.view)).toBeUndefined();
});
