/// <reference types="bun" />
// The editor's session through its controller (#908, #922): Save serialises once, writes one
// layout version, and the unsaved dot clears only once the store kept it.
import { expect, test } from "bun:test";
import { keyed } from "../../../../../../packages/builder/src/editor/key.ts";
import { writes } from "./line.harness.ts";
import { answered, bench, clickOn, KEPT, key, named, saved, type Bench } from "./editor.harness.ts";

/** A bench in Gebäude zeichnen with one building drawn: something unsaved. Each bake key a kept
 * Save tells goes to `baked`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the test's list, filled.
function drawn(baked: string[] = []): Bench {
  const drawing = bench(undefined, {
    bake: (told) => {
      baked.push(told);
    },
  });

  key(drawing.editor, "b");
  clickOn(drawing.editor, [0, 0]);
  clickOn(drawing.editor, [4, 0]);
  clickOn(drawing.editor, [4, -3]);
  drawing.calls.length = 0;

  return drawing;
}

test("Save serialises the scene once and asks for one layout version from today", async () => {
  const { editor, engine, calls, asked } = drawn();

  editor.act("save");

  // Serialised once; the engine's own `unplaced` looks the modules over, and is no call told.
  expect(named(calls)).toEqual(["save"]);
  expect(asked).toHaveLength(1);
  expect(asked[0]?.document).toBe(saved(engine));
  // The day the layout applies from: today's midnight where the person is.
  expect(asked[0]?.appliesFrom).toBe(new Date(2026, 10, 27).toISOString());
  // Not kept yet: the dot stays.
  expect(editor.view).toMatchObject({ unsaved: true, saving: true });

  asked[0]?.answer(KEPT);
  await answered(editor);

  expect(editor.view).toMatchObject({ unsaved: false, saving: false });
  expect(editor.view.unkept).toBeUndefined();
  expect(named(calls)).toEqual(["save"]);
});

test("Ctrl+S and Cmd+S save as Save does", () => {
  const { editor, calls, asked } = drawn();

  expect(key(editor, "s", { ctrl: true })).toBe(true);
  asked[0]?.answer(KEPT);
  expect(key(editor, "S", { meta: true })).toBe(true);

  // One Save at a time: the second waits for no answer and asks for nothing.
  expect(named(calls)).toEqual(["save"]);
  expect(asked).toHaveLength(1);
});

test("the dot stays where the core refuses the save, with its reason until the next Save", async () => {
  const { editor, asked } = drawn();

  editor.act("save");
  asked[0]?.answer({ problem: "layout.document" });
  await answered(editor);

  expect(editor.view).toMatchObject({
    unsaved: true,
    saving: false,
    unkept: { problem: "layout.document" },
  });

  editor.act("save");

  expect(editor.view.unkept).toBeUndefined();

  asked[1]?.answer(KEPT);
  await answered(editor);

  expect(editor.view).toMatchObject({ unsaved: false, saving: false });
});

test("the dot stays where the core is not reached", async () => {
  const { editor, asked } = drawn();

  editor.act("save");
  asked[0]?.lose();
  await answered(editor);

  expect(editor.view).toMatchObject({ unsaved: true, saving: false, unkept: {} });
});

test("in Gebäude zeichnen an edit made while a save is under way keeps the dot", async () => {
  const { editor, asked } = drawn();

  editor.act("save");
  clickOn(editor, [10, 10]);
  clickOn(editor, [14, 10]);
  clickOn(editor, [14, 7]);
  asked[0]?.answer(KEPT);
  await answered(editor);

  expect(editor.view).toMatchObject({ unsaved: true, saving: false });
});

test("a Save the store kept tells its scene's bake key once, after the store answered (ADR 35 Occlusion bake)", async () => {
  const baked: string[] = [];
  const { editor, engine, asked } = drawn(baked);

  editor.act("save");

  expect(baked).toEqual([]);

  asked[0]?.answer(KEPT);
  await answered(editor);

  const bakeKey = engine.bakeKey();

  expect<unknown[]>(baked).toEqual([bakeKey]);
  expect(bakeKey).toMatch(/^[0-9a-f]{64}$/u);
});

test("a Save refused or not reached tells no bake key", async () => {
  const baked: string[] = [];
  const { editor, asked } = drawn(baked);

  editor.act("save");
  asked[0]?.answer({ problem: "layout.document" });
  await answered(editor);
  editor.act("save");
  asked[1]?.lose();
  await answered(editor);

  expect(baked).toEqual([]);
});

test("an edit made while the Save is under way tells no bake key: the scene is no longer the one kept", async () => {
  const baked: string[] = [];
  const { editor, asked } = drawn(baked);

  editor.act("save");
  clickOn(editor, [10, 10]);
  clickOn(editor, [14, 10]);
  clickOn(editor, [14, 7]);
  asked[0]?.answer(KEPT);
  await answered(editor);

  expect(baked).toEqual([]);
});

test("an editor opened on a stored document loads it and has nothing unsaved", () => {
  const first = drawn();
  const document = saved(first.engine);

  const reopened = bench(document);

  // Loaded, then only read, to frame it.
  expect(writes(reopened.calls)).toEqual(["load"]);
  expect(reopened.calls[0]?.args).toEqual([document]);
  expect(saved(reopened.engine)).toBe(document);
  expect(reopened.editor.view).toMatchObject({ mode: "select", unsaved: false });
});

test("Home's new document is keyed: it offers templates, has nothing unsaved, and Save carries its key", () => {
  const { editor, asked } = bench(keyed(undefined, () => "k"));

  expect(editor.view).toMatchObject({ templates: true, unsaved: false });

  editor.act("template.bungalow");
  editor.act("save");

  expect(JSON.parse(asked[0]?.document ?? "{}")).toMatchObject({ key: "k" });
});

test("a stored document the engine does not read fails the open", () => {
  expect(() => bench('{"version":2,"nextId":1,"scene":{"buildings":[]}}')).toThrow(
    "unknown_format_version",
  );
});

test("the day chosen in the inspector's foot is the day the layout applies from", () => {
  const { editor, asked } = drawn();

  // Today, until another day is chosen.
  expect(editor.view.day).toBe("2026-11-27");

  editor.enter({ day: "2026-11-01" });
  editor.act("save");

  expect(editor.view.day).toBe("2026-11-01");
  expect(asked[0]?.appliesFrom).toBe(new Date(2026, 10, 1).toISOString());
});

test("after Save the core's answer shows: the day it applies from and its warnings", async () => {
  const { editor, asked } = drawn();

  editor.act("save");
  asked[0]?.answer({ appliesFrom: "2026-10-31T23:00:00Z", warnings: ["Süd: 640 V > 600 V"] });
  await answered(editor);

  expect(editor.view.kept).toEqual({
    appliesFrom: "2026-10-31T23:00:00Z",
    warnings: ["Süd: 640 V > 600 V"],
  });

  // A refusal replaces it.
  editor.act("save");

  expect(editor.view.kept).toBeUndefined();

  asked[1]?.answer({ problem: "layout.document" });
  await answered(editor);

  expect(editor.view).toMatchObject({ unkept: { problem: "layout.document" } });
  expect(editor.view.kept).toBeUndefined();
});

/** The key a keyed document carries. */
const keyOf = (document: string): string | undefined => /"key":"([^"]+)"/u.exec(document)?.[1];

test("a new document on a plain-http address, where the browser gives no crypto.randomUUID, still gets a key", () => {
  const real = globalThis.crypto;

  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: real.getRandomValues.bind(real) },
  });

  try {
    const first = keyOf(keyed("{}"));

    expect(first).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u);
    expect(keyOf(keyed("{}"))).not.toBe(first);
  } finally {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: real });
  }
});
