// Wiring from the menu and a module's page (#960, ADR 35 *Wiring a selection*, *Modules*): the
// menu says how many modules are to wire and names each string it wires them into; a module's
// page changes its string to none, another or a new one. The controller's own cases are
// `wire-steps.test.ts` and `module-string.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorMenu from "../../../../../../packages/builder/src/editor/EditorMenu.svelte";
import EditorModules from "../../../../../../packages/builder/src/editor/EditorModules.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";

test("the menu says how many modules are to wire and offers each string by its name", async () => {
  const acted: string[] = [];

  await render(EditorMenu, {
    menu: {
      at: [20, 20],
      items: [
        { action: "wire.into.21", name: "Süd" },
        { action: "wire.new" },
        { action: "wire.unwire" },
        { action: "wire.drop" },
      ],
    },
    toWire: 2,
    onact: (action: string) => {
      acted.push(action);
    },
  });

  await expect.element(page.getByText("2 Module ausgewählt")).toBeVisible();
  await page.getByRole("menuitem", { name: "In Süd" }).click();
  await page.getByRole("menuitem", { name: "In neuen String" }).click();
  await page.getByRole("menuitem", { name: "Lösen" }).click();
  await page.getByRole("menuitem", { name: "Auswahl aufheben" }).click();

  expect(acted).toEqual(["wire.into.21", "wire.new", "wire.unwire", "wire.drop"]);
});

test("for micro-inverters to wire the menu counts them and offers a new AC circuit", async () => {
  await render(EditorMenu, {
    menu: {
      at: [20, 20],
      items: [{ action: "wire.into.25", name: "Garage" }, { action: "wire.new" }],
    },
    toWire: 2,
    microInverters: true,
    onact: () => {},
  });

  await expect.element(page.getByText("2 Mikrowechselrichter ausgewählt")).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "In Garage" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "In neuen AC-Kreis" })).toBeVisible();
});

test("a module's page changes its string to another, a new one or none", async () => {
  const entered: Entry[] = [];

  await render(EditorModules, {
    one: {
      id: 15,
      kind: "module",
      values: {
        kind: "module",
        field: 14,
        at: [1, 2],
        orientation: "portrait",
        string: 21,
        needsNewPlace: false,
      },
    },
    types: [],
    fill: undefined,
    laying: { orientation: "portrait", gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
    restring: {
      string: 21,
      strings: [
        { id: 21, name: "Süd" },
        { id: 22, name: "Ost" },
      ],
    },
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
    onact: (action: string) => {
      entered.push({ day: action });
    },
  });

  const strings = page.getByRole("group", { name: "String" });

  await expect.element(strings.getByRole("radio", { name: "Süd" })).toBeChecked();
  await strings.getByRole("radio", { name: "Ost" }).click();
  await strings.getByRole("radio", { name: "Neuer String" }).click();
  await strings.getByRole("radio", { name: "Kein String" }).click();

  expect(entered).toEqual([
    { wire: [15], into: 22 },
    { wire: [15], into: "new" },
    { unwire: [15] },
  ]);
});
