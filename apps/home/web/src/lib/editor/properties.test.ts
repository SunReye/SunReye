/// <reference types="bun" />
// Properties (#944, ADR 31 *set*): what no handle sizes, entered in the inspector, is the engine's
// `set`, one undo step; a building's name shows in its list row and on its inspected page. Every
// test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, made, saved } from "./editor.harness.ts";
import { edits } from "./resize.harness.ts";
import { GABLED, gabled, ON_GABLED } from "./shapes.harness.ts";
import { HOUSE, ON_PANE, windowed } from "./openings.harness.ts";

const RIGHT = { button: 2 } as const;

test("in Select a part's roof colour entered is one set, taken back by one undo", () => {
  const { editor, engine, calls } = bench(gabled());
  const before = saved(engine);

  clickAt(editor, ON_GABLED);
  calls.length = 0;
  editor.enter({ ids: [GABLED.part], property: "roofColour", value: "#a5452c" });

  expect(made(edits(calls))).toEqual([
    [{ op: "set", ids: [GABLED.part], property: "roofColour", value: "#a5452c" }],
  ]);
  expect(editor.view.inspected[0]?.values).toMatchObject({ roofColour: "#a5452c" });

  editor.act("undo");

  expect(saved(engine)).toBe(before);
});

test("in Select a building's name is listed in its row and named on its inspected page", () => {
  const { editor } = bench(gabled());

  editor.act("level.buildings");
  editor.enter({ ids: [GABLED.building], property: "name", value: "Garage" });

  expect(editor.view.listed[0]).toMatchObject({ id: GABLED.building, label: "Garage" });

  editor.select(GABLED.building);

  // A building of one part is its part's page, which names the building.
  expect(editor.view.inspected).toMatchObject([
    { id: GABLED.part, kind: "part", building: GABLED.building, name: "Garage" },
  ]);

  editor.enter({ ids: [GABLED.building], property: "name" });

  expect(editor.view.listed[0]?.label).toBeUndefined();
  expect(editor.view.inspected[0]?.name).toBeUndefined();
});

test("in Select a blank name is refused and said why", () => {
  const { editor, engine } = bench(gabled());
  const before = saved(engine);

  editor.enter({ ids: [GABLED.building], property: "name", value: " " });

  expect(editor.view.refused).toEqual({ code: "invalid_name", ids: [GABLED.building] });
  expect(saved(engine)).toBe(before);
});

test("in Select Properties on a house right-clicked on a sheet names its building on the part's page", () => {
  const { editor } = bench(gabled(), { sheeted: () => true });

  clickAt(editor, ON_GABLED, RIGHT);
  editor.act("properties", "menu");

  expect(editor.view.inspected).toEqual([
    expect.objectContaining({ id: GABLED.part, kind: "part", building: GABLED.building }),
  ]);

  editor.enter({ ids: [GABLED.building], property: "name", value: "Garage" });

  expect(editor.view.inspected[0]).toMatchObject({ building: GABLED.building, name: "Garage" });
});

test("in Select a window's night light entered is one set, read back, and taken back by one undo", () => {
  const { editor, engine, calls } = bench(windowed());
  const before = saved(engine);

  clickAt(editor, ON_PANE);

  expect(editor.view.inspected[0]?.values).toMatchObject({ light: "auto" });

  calls.length = 0;
  editor.enter({ ids: [HOUSE.first], property: "light", value: "off" });

  expect(made(edits(calls))).toEqual([
    [{ op: "set", ids: [HOUSE.first], property: "light", value: "off" }],
  ]);
  expect(editor.view.inspected[0]?.values).toMatchObject({ light: "off" });

  editor.act("undo");

  expect(saved(engine)).toBe(before);
});
