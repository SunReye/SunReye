/// <reference types="bun" />
// The context menu as a tree (ADR 31 *The menu*, #1017): groups of rows, with what is added in
// submenus one level deep. The entries themselves are `menu.test.ts`'s.
import { expect, test } from "bun:test";
import type { Item } from "../../../../../../packages/builder/src/editor/menu.ts";
import { treeOf } from "../../../../../../packages/builder/src/editor/menu-tree.ts";

/** A group as the actions of its entries, a submenu as `id: its actions`. */
function outline(items: readonly Item[]): unknown[][] {
  return treeOf(items).map((group) =>
    group.map((entry) =>
      entry.kind === "item"
        ? entry.item.action
        : { [entry.id]: entry.items.map(({ action }) => action) },
    ),
  );
}

test("what is added on a wall stands in one submenu after the verbs, Duplicate and Delete last", () => {
  expect(
    outline([
      { action: "move" },
      { action: "delete" },
      { action: "add.window" },
      { action: "add.balcony" },
      { action: "duplicate" },
    ]),
  ).toEqual([["move"], [{ wall: ["add.window", "add.balcony"] }], ["duplicate", "delete"]]);
});

test("ready roofs, dormers, roof items and obstacles each get a submenu of their own", () => {
  expect(
    outline([
      { action: "roof.satteldach" },
      { action: "roof.pultdach" },
      { action: "dormer.walmgaube" },
      { action: "add.roofChimney" },
      { action: "add.rackField", why: "roof_not_here" },
      { action: "add.box" },
      { action: "add.hedge" },
    ]),
  ).toEqual([
    [
      { roof: ["roof.satteldach", "roof.pultdach"] },
      { dormer: ["dormer.walmgaube"] },
      { onRoof: ["add.roofChimney", "add.rackField"] },
      { ground: ["add.box", "add.hedge"] },
    ],
  ]);
});

test("a device is stood on the ground and hung on a wall, by whether the menu adds to a wall", () => {
  const device: Item = { action: "add.battery.7", name: "Deye · Batteriespeicher" };

  expect(outline([device])).toEqual([[{ device: ["add.battery.7"] }]]);
  expect(outline([{ action: "add.window" }, device])).toEqual([
    [{ wall: ["add.window"] }, { deviceWall: ["add.battery.7"] }],
  ]);
});

test("a device with none to place stays one greyed row, not a submenu", () => {
  expect(outline([{ action: "add.equipment", why: "no_device" }])).toEqual([["add.equipment"]]);
});

test("the drawing tools stand in one submenu after what is added, and Ansicht ausrichten after it", () => {
  expect(
    outline([
      { action: "alignView" },
      { action: "line" },
      { action: "rectangle" },
      { action: "roof.satteldach" },
    ]),
  ).toEqual([[{ roof: ["roof.satteldach"] }], [{ draw: ["line", "rectangle"] }], ["alignView"]]);
});

test("a roof face's menu leads with its roof view, then its own actions, what is added on the roof, and Alle Module löschen", () => {
  expect(
    outline([
      { action: "clearFace" },
      { action: "fillFace" },
      { action: "layRow" },
      { action: "add.roofChimney" },
      { action: "wire.auto.11" },
      { action: "roofView" },
    ]),
  ).toEqual([
    ["roofView"],
    ["fillFace", "layRow", "wire.auto.11"],
    [{ onRoof: ["add.roofChimney"] }],
    ["clearFace"],
  ]);
});

test("a module's optimizer and micro-inverter types each stand in a submenu, between its actions and Delete", () => {
  expect(
    outline([
      { action: "delete" },
      { action: "optimizer.attach.18", name: "Maker P1", ticked: true },
      { action: "optimizer.detach" },
      { action: "microInverter.attach.30", name: "Maker M1" },
      { action: "move" },
    ]),
  ).toEqual([
    ["move"],
    [
      { optimizer: ["optimizer.attach.18", "optimizer.detach"] },
      { microInverter: ["microInverter.attach.30"] },
    ],
    ["delete"],
  ]);
});

test("Roof from lines' menu groups what a line is before the roof", () => {
  expect(
    outline([{ action: "makeRoof", enter: true }, { action: "step" }, { action: "eave" }]),
  ).toEqual([["step", "eave"], ["makeRoof"]]);
});

test("a module's strings stand in a submenu: none, each string, a new one", () => {
  expect(
    outline([
      { action: "string.new" },
      { action: "string.into.18", name: "String 1", ticked: true },
      { action: "string.none" },
      { action: "move" },
      { action: "delete" },
    ]),
  ).toEqual([["move"], [{ string: ["string.new", "string.into.18", "string.none"] }], ["delete"]]);
});

test("a menu with no rows has no groups", () => {
  expect(treeOf([])).toEqual([]);
});
