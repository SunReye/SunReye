/// <reference types="bun" />
// Whether the scene has a building (ADR 33): the aerial image shows under an empty scene to trace
// on, and is put away once a building stands.
import { expect, test } from "bun:test";
import { bench } from "./editor.harness.ts";
import { twoHouses } from "./selecting.harness.ts";

test("an empty scene has no building; a stored one has", () => {
  expect(bench().editor.view.built).toBe(false);
  expect(bench(twoHouses()).editor.view.built).toBe(true);
});

test("a placed template makes the scene built, and undoing it makes it empty again", () => {
  const { editor } = bench();

  editor.act("template.detachedHouse");

  expect(editor.view.built).toBe(true);

  editor.act("undo");

  expect(editor.view.built).toBe(false);
});
