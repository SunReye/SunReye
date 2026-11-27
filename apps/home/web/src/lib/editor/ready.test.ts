/// <reference types="bun" />
// Ready roofs and ready dormers (ADR 35 *Ready shapes*, #928): a ready roof from the Buildings
// level's add list goes in the first free place, a ready dormer from a roof face's menu where it
// was clicked; each one undo step, what it made selected. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { ReadyDormer, ReadyRoof } from "@sunreye/scene";
import { bench, clickAt, named, saved } from "./editor.harness.ts";
import { ON_A, twoHouses } from "./selecting.harness.ts";

const ROOFS: readonly ReadyRoof[] = [
  "satteldach",
  "pultdach",
  "flachdach",
  "walmdach",
  "zeltdach",
  "mansarddach",
  "mansardwalmdach",
  "tonnendach",
  "versetztesPultdach",
  "sheddach",
  "schmetterlingsdach",
  "schleppdach",
  "flachdachMitAttika",
  "krueppelwalmdach",
];

const DORMERS: readonly ReadyDormer[] = [
  "schleppgaube",
  "satteldachgaube",
  "walmgaube",
  "flachdachgaube",
  "zwerchhaus",
];

/** The operations applied. */
const applied = (calls: ReturnType<typeof bench>["calls"]): unknown[] =>
  calls.flatMap(({ name, args }) => (name === "apply" ? [args[0]] : []));

test("in Select a ready roof in an empty scene stands centred on the origin, selected", () => {
  const { editor, engine, calls } = bench();

  editor.act("roof.satteldach");

  expect(applied(calls)).toEqual([
    {
      op: "placeRoof",
      roof: "satteldach",
      corner: [-5, -4],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
  ]);

  const [building] = editor.view.selection;

  expect(engine.rectangle([building ?? NaN])).toMatchObject({ corner: [-5, -4], turn: 0 });
  expect(editor.view).toMatchObject({ unsaved: true, templates: false });
});

test.each(ROOFS)("in Select the ready roof %s is placed and selected", (roof) => {
  const { editor } = bench();

  editor.act(`roof.${roof}`);

  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.selection).toHaveLength(1);
});

test("in Select a ready roof goes 1 m east past the buildings there are", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("roof.walmdach");

  // House B's east wall stands at x = 10.
  expect(applied(calls)).toMatchObject([{ op: "placeRoof", corner: [11, -4] }]);
  expect(editor.view.refused).toBeUndefined();
});

/** A detached house's document: its south face rises from z = 4 to its ridge at z = 0. */
function house(): string {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  return saved(engine);
}

/** A place on the house's south roof face, 1 m in from its eave at x = 1. */
const ON_SOUTH = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;

test("in Select a right click on a sloped roof face offers the ready dormers", () => {
  const { editor } = bench(house());

  clickAt(editor, ON_SOUTH, { button: 2 });

  const actions = editor.view.menu?.items.map(({ action }) => action) ?? [];

  expect(actions.filter((action) => action.startsWith("dormer."))).toEqual(
    DORMERS.map((dormer) => `dormer.${dormer}` as const),
  );
});

test("in Select a ready dormer from the menu stands where the face was clicked, selected", () => {
  const { editor, engine, calls } = bench(house());
  const before = saved(engine);

  clickAt(editor, ON_SOUTH, { button: 2 });
  calls.length = 0;
  editor.act("dormer.schleppgaube");

  const [placed] = applied(calls);

  expect(placed).toMatchObject({
    op: "placeDormer",
    dormer: "schleppgaube",
    width: 2,
    depth: 1.5,
  });
  expect(named(calls).filter((name) => name !== "read")).toEqual(["apply"]);
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.menu).toBeUndefined();

  const [part] = editor.view.selection;
  const reading = engine.read([part ?? NaN]);

  expect("refused" in reading ? undefined : reading.derived.get(part ?? NaN)?.kind).toBe("part");

  editor.act("undo");

  expect(saved(engine).replace(/"nextId":\d+/u, "")).toBe(before.replace(/"nextId":\d+/u, ""));
});

test("in Select a right click on a level roof offers no dormer", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A, { button: 2 });

  expect(editor.view.menu?.items.some(({ action }) => action.startsWith("dormer."))).toBe(false);
});
