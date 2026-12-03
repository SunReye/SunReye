/// <reference types="bun" />
// The page for several objects (#1026, ADR 35 *The inspector*): the values `set` takes for all of
// them are shown once, "gemischt" where they differ, and typed once as one `set` of every id, one
// undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { coloured } from "../../../../../../packages/builder/src/editor/properties.ts";
import { sharedOf } from "../../../../../../packages/builder/src/editor/shared.ts";
import { bench, clickAt, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { A, B, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";

/** Houses A and B both selected, the Buildings level's parts. */
function both(): ReturnType<typeof bench> {
  const benched = bench(twoHouses());

  clickAt(benched.editor, ON_A);
  clickAt(benched.editor, ON_B, { held: { shift: true } });
  benched.calls.length = 0;

  return benched;
}

test("in Select several parts share a colour typed once, one set of every id and one undo step", () => {
  const { editor, calls } = both();

  expect(sharedOf(editor.view.inspected)).toMatchObject({
    kind: "part",
    ids: [A.part, B.part],
    roofColour: { mixed: false },
  });

  editor.enter(coloured([A.part, B.part], "roofColour", "#383e42")!);

  expect(applied(calls)).toEqual([
    { op: "set", ids: [A.part, B.part], property: "roofColour", value: "#383e42" },
  ]);
  expect(sharedOf(editor.view.inspected)).toMatchObject({
    roofColour: { mixed: false, value: "#383e42" },
  });

  key(editor, "z", { ctrl: true });

  expect(sharedOf(editor.view.inspected)).toMatchObject({ roofColour: { mixed: false } });
  expect(sharedOf(editor.view.inspected)).not.toMatchObject({
    roofColour: { value: "#383e42" },
  });
});

test("in Select several parts whose colours differ show it mixed, and one common colour once equal", () => {
  const { editor } = both();

  editor.enter({ ids: [A.part], property: "roofColour", value: "#9c3b26" });

  expect(sharedOf(editor.view.inspected)).toMatchObject({ roofColour: { mixed: true } });

  editor.enter({ ids: [B.part], property: "roofColour", value: "#9c3b26" });

  expect(sharedOf(editor.view.inspected)).toMatchObject({
    roofColour: { mixed: false, value: "#9c3b26" },
  });
});

test("in Select objects of different kinds, or one alone, share nothing", () => {
  const { editor, engine } = both();
  const [part] = editor.view.inspected;
  const read = engine.read([A.face]);
  const values = "refused" in read ? undefined : read.derived.get(A.face);

  if (values === undefined) throw new TypeError("no face");

  expect(values.kind).toBe("face");
  expect(sharedOf(editor.view.inspected.slice(0, 1))).toBeUndefined();
  expect(sharedOf([part!, { id: A.face, kind: "face", values }])).toBeUndefined();
});
