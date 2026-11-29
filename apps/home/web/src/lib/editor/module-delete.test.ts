/// <reference types="bun" />
// Delete in Module never removes a roof face; in Dach it does (#908, #934). Every test names its
// mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, key, named, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { A, ON_A, twoHouses } from "./selecting.harness.ts";

test("in Select in Module Delete, by key or menu, changes nothing on a roof face; in Dach it removes it", () => {
  const { editor, engine, calls } = bench(twoHouses());
  const before = saved(engine);

  editor.filter("module");
  clickAt(editor, ON_A);
  calls.length = 0;

  expect(key(editor, "Delete")).toBe(false);

  editor.act("delete");

  expect(named(calls)).toEqual([]);
  expect(saved(engine)).toBe(before);
  expect(editor.view.selection).toEqual([A.face]);

  editor.filter("dach");

  expect(key(editor, "Delete")).toBe(true);
  expect(applied(calls).at(-1)).toEqual({ op: "delete", ids: [A.face] });
  expect(saved(engine)).not.toBe(before);
});
