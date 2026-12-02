/// <reference types="bun" />
// The Ertrag level (ADR 31, ADR 37, #1000): it puts a filter in force that picks modules and roof
// faces in Select alone, and shows the page's results, which follow the editor's steps. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import type { View } from "../../../../../../packages/builder/src/editor/view.ts";
import { Gate, local } from "../results/local.harness.ts";
import {
  COMPILED,
  FakeClock,
  PAUSE,
  RUN,
  house,
  scene,
  strung,
} from "../results/results.harness.ts";
import { aimedAt, bench, clickAt, key, named, type Bench } from "./editor.harness.ts";

/** The editor on the results harness's house, or `on`, its results on Workers on the test's
 * thread. */
function benched(on = house()): Bench & { readonly clock: FakeClock } {
  const clock = new FakeClock();

  const benchd = bench(scene(on), {
    results: { module: COMPILED, workers: 2, spawn: local(new Gate()), clock, pause: PAUSE },
  });

  return { ...benchd, clock };
}

/** The view the editor next publishes that `holds`. */
function until(editor: Bench["editor"], holds: (view: View) => boolean): Promise<View> {
  if (holds(editor.view)) return Promise.resolve(editor.view);

  const { promise, resolve } = Promise.withResolvers<View>();

  const stop = editor.subscribe((view) => {
    if (!holds(view)) return;

    stop();
    resolve(view);
  });

  return promise;
}

test("in Select the Ertrag level puts its filter in force: modules and roof faces, Select alone", () => {
  const { editor } = bench();

  editor.act("level.ertrag");

  expect(editor.view).toMatchObject({ level: "ertrag", filter: "ertrag", modes: ["select"] });
});

/** Where the house's first module, 15, lies on its south face. */
const ON_MODULE = [2.5, 4.5, 6.5] as const;

test("in Select the Ertrag level edits nothing: no Delete, no typed value, no module lifted", () => {
  const { editor, calls, later } = bench(scene(house()));

  editor.act("level.ertrag");
  clickAt(editor, ON_MODULE, { button: 2 });

  expect(editor.view.selection).toEqual([15]);
  expect(editor.view.menu?.items).toEqual([{ action: "properties" }]);

  calls.length = 0;
  key(editor, "Delete");
  editor.enter({ id: 11, field: "setback", value: 0.5 });
  aimedAt(editor, "down", ON_MODULE);
  later(300);

  expect(editor.view.lifted).toBeUndefined();
  expect(named(calls).filter((name) => !["elements", "read", "pick"].includes(name))).toEqual([]);
});

test("in Select the Ertrag level starts no template and adds nothing", () => {
  const empty = bench();

  empty.editor.act("level.ertrag");
  empty.calls.length = 0;
  empty.editor.act("template.detachedHouse");

  expect(empty.editor.view.templates).toBe(false);

  const built = bench(scene(house()));

  built.editor.act("level.ertrag");
  // The south face, 11, picked alone: elsewhere Fill face would lay its modules.
  built.editor.select(11);
  built.calls.length = 0;
  built.editor.act("fillFace");

  expect(named([...empty.calls, ...built.calls]).filter((name) => name === "apply")).toEqual([]);
});

test("in Select the results follow the scene: a year once edits pause, stale after a step", async () => {
  const { editor, idle, clock } = benched();

  editor.results?.run(RUN);
  idle();
  clock.pass(PAUSE);

  const { results } = await until(editor, (view) => view.results?.year !== undefined);
  const fresh = house().year(RUN);

  expect(results?.year).toEqual({ answer: fresh, stale: false });

  editor.act("level.modules");
  clickAt(editor, [2.5, 4.5, 6.5]);
  key(editor, "Delete");
  idle();

  expect(editor.view.results?.year?.stale).toBe(true);

  clock.pass(PAUSE);

  const after = await until(editor, (view) => view.results?.year?.stale === false);

  expect(after.results?.year?.answer).not.toEqual(fresh);
});

test("in Select a refused year draws its ids red in Ertrag, a string by its modules, and nowhere else", async () => {
  // String 18 holds modules 15, 16 and 17; its cable has no cross-section.
  const { editor, idle, clock } = benched(strung());

  editor.act("level.ertrag");
  editor.results?.run({ ...RUN, cables: { dc: { "18": { length: 12, crossSection: 0 } } } });
  idle();
  clock.pass(PAUSE);

  const refused = await until(editor, (view) => view.results?.year !== undefined);

  expect(refused.results?.year?.answer).toEqual({ refused: { code: "invalid_number", ids: [18] } });
  expect(refused.red).toEqual([15, 16, 17]);

  editor.act("level.modules");

  expect(editor.view.red).toEqual([]);

  editor.act("level.ertrag");

  expect(editor.view.red).toEqual([15, 16, 17]);
});
