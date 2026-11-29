/// <reference types="bun" />
// The draft mirror (#908 *Session*, ADR 31 *In memory*): each committed step is mirrored in the
// browser's storage once the page is idle, never a drag's previews, dropped once a Save is kept;
// a new controller over the same storage offers "Restore unsaved changes".
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { writes } from "./line.harness.ts";
import {
  answered,
  bench,
  clickAt,
  clickOn,
  KEPT,
  key,
  named,
  pointer,
  saved,
  storage,
  type Storage,
} from "./editor.harness.ts";
import { ON_A, twoHouses } from "./selecting.harness.ts";
import { dragArrow } from "./transform.harness.ts";

/** In Rectangle, a building drawn from corner to corner. */
function rectangle(
  editor: Parameters<typeof clickOn>[0],
  from: readonly [number, number],
  to: readonly [number, number],
): void {
  key(editor, "b");
  clickOn(editor, from);
  clickOn(editor, to);
}

test("in Rectangle a drawn building is mirrored once the page is idle, not before", () => {
  const drafts = storage();
  const { editor, engine, idle } = bench(undefined, { drafts });

  rectangle(editor, [0, 0], [4, -3]);

  expect(drafts.text).toBeNull();

  idle();

  expect(drafts.text).toBe(saved(engine));
});

test("in Move a drag's previews are never mirrored; its commit is", () => {
  const drafts = storage();
  const { editor, engine, idle } = bench(twoHouses(), { drafts });
  const before = saved(engine);

  clickAt(editor, ON_A);
  key(editor, "m");

  const last = dragArrow(editor, "x", [1, 2]);

  // Idle during the drag: nothing is written.
  idle();

  expect(drafts.text).toBeNull();

  pointer(editor, "up", last);
  idle();

  expect(drafts.text).toBe(saved(engine));
  expect(drafts.text).not.toBe(before);
});

test("a kept Save drops the mirror; a step made while it was under way stays mirrored", async () => {
  const drafts = storage();
  const { editor, engine, asked, idle } = bench(undefined, { drafts });

  rectangle(editor, [0, 0], [4, -3]);
  idle();
  editor.act("save");
  asked[0]?.answer(KEPT);
  await answered(editor);

  expect(drafts.text).toBeNull();

  clickOn(editor, [10, 10]);
  clickOn(editor, [14, 7]);
  idle();
  editor.act("save");
  clickOn(editor, [20, 10]);
  clickOn(editor, [24, 7]);
  idle();
  asked[1]?.answer(KEPT);
  await answered(editor);

  expect(drafts.text).toBe(saved(engine));
});

/** What a crashed editor left: its storage and the draft in it. */
interface Crashed {
  readonly drafts: Storage;
  readonly draft: string;
}

/** `document` as JSON, its key apart: a draft mirrored before keys is given one when restored
 * (ADR 34). */
function unkeyed(document: string): { readonly key: unknown; readonly rest: unknown } {
  const { key, ...rest } = JSON.parse(document) as Record<string, unknown>;

  return { key, rest };
}

/** A storage holding the draft a crashed editor left: a building drawn and never saved. */
function crashed(): Crashed {
  const drafts = storage();
  const { editor, engine, idle } = bench(undefined, { drafts });

  rectangle(editor, [0, 0], [4, -3]);
  idle();

  return { drafts, draft: saved(engine) };
}

test("after a crash a new controller over the same storage offers to restore; restoring loads the draft", () => {
  const { drafts, draft } = crashed();
  const { editor, engine, calls } = bench(undefined, { drafts });

  expect(editor.view).toMatchObject({ restore: true, unsaved: false });

  calls.length = 0;
  editor.act("restore");

  // Loaded, then only read, to frame it.
  expect(writes(calls)).toEqual(["load"]);
  expect(unkeyed(saved(engine))).toEqual({ key: expect.any(String), rest: unkeyed(draft).rest });
  // Restored is not saved: the dot shows and the draft stays mirrored.
  expect(editor.view).toMatchObject({ restore: false, unsaved: true });
  expect(drafts.text).toBe(draft);
});

test("declining the draft drops it: the next controller offers nothing", () => {
  const { drafts } = crashed();
  const { editor, calls } = bench(undefined, { drafts });

  calls.length = 0;
  editor.act("decline");

  expect(named(calls)).toEqual([]);
  expect(editor.view.restore).toBe(false);
  expect(drafts.text).toBeNull();
  expect(bench(undefined, { drafts }).editor.view.restore).toBe(false);
});

test("in Rectangle a step taken instead of answering the offer declines it", () => {
  const { drafts } = crashed();
  const { editor, engine, idle } = bench(undefined, { drafts });

  rectangle(editor, [10, 0], [14, -3]);

  expect(editor.view.restore).toBe(false);

  idle();

  expect(drafts.text).toBe(saved(engine));
});

test("in Select a draft restored over a stored scene replaces it: nothing of the stored one stays", () => {
  const drafts = storage();
  const stored = twoHouses();
  const crashing = bench(stored, { drafts });

  // The session took house A away and placed a ready roof east of B.
  clickAt(crashing.editor, ON_A);
  key(crashing.editor, "Delete");
  crashing.editor.act("roof.satteldach");
  crashing.idle();

  const { editor, engine, calls } = bench(stored, { drafts });

  clickAt(editor, ON_A);
  calls.length = 0;
  editor.act("restore");

  expect(unkeyed(saved(engine)).rest).toEqual(unkeyed(drafts.text ?? "{}").rest);
  expect(editor.view).toMatchObject({ selection: [], inspected: [] });

  // A ready roof goes 1 m east of what the draft holds: its ready roof's east wall at x = 21.
  editor.act("roof.walmdach");

  const placed = calls.flatMap(({ name, args }) => (name === "apply" ? [args[0]] : []));

  expect(placed).toMatchObject([{ op: "placeRoof", corner: [22, -4] }]);
});
