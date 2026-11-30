// Optimizers from the menu and a module's page (#969): the menu names each type it attaches and
// offers taking one off; a module's page attaches one, changes its type or takes it off. The
// controller's own cases are `optimizers.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorMenu from "../../../../../../packages/builder/src/editor/EditorMenu.svelte";
import EditorModules from "../../../../../../packages/builder/src/editor/EditorModules.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";

const MODULE = {
  id: 15,
  kind: "module",
  values: {
    kind: "module",
    field: 14,
    at: [1, 2],
    orientation: "portrait",
    needsNewPlace: false,
  },
} as const;

const TYPES = [
  { id: 18, name: "Maker P1", served: 1 },
  { id: 19, name: "Maker Q1", served: 1 },
];

/** EditorModules on module 15, its optimizer as `optimized`, noting what it enters. */
async function modulePage(optimized: {
  readonly optimizer?: number;
  readonly type?: number;
}): Promise<Entry[]> {
  const entered: Entry[] = [];

  await render(EditorModules, {
    one: MODULE,
    types: [],
    fill: undefined,
    laying: { orientation: "portrait", gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
    restring: undefined,
    optimized: { ...optimized, types: TYPES },
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
    onact: () => {},
  });

  return entered;
}

test("the menu attaches each optimizer type by its name, and takes one off", async () => {
  const acted: string[] = [];

  await render(EditorMenu, {
    menu: {
      at: [20, 20],
      items: [{ action: "optimizer.attach.19", name: "Maker P2" }, { action: "optimizer.detach" }],
    },
    onact: (action: string) => {
      acted.push(action);
    },
  });

  await page.getByRole("menuitem", { name: "Optimierer Maker P2 anbringen" }).click();
  await page.getByRole("menuitem", { name: "Optimierer entfernen" }).click();

  expect(acted).toEqual(["optimizer.attach.19", "optimizer.detach"]);
});

test("a module's page attaches an optimizer of a type serving one", async () => {
  const entered = await modulePage({});
  const optimizer = page.getByRole("group", { name: "Optimierer" });

  await expect.element(optimizer.getByRole("radio", { name: "Kein Optimierer" })).toBeChecked();
  await optimizer.getByRole("radio", { name: "Maker P1" }).click();

  expect(entered).toEqual([{ attach: [15], type: 18 }]);
});

test("a module's page changes its optimizer's type, or takes it off", async () => {
  const entered = await modulePage({ optimizer: 20, type: 18 });
  const optimizer = page.getByRole("group", { name: "Optimierer" });

  await optimizer.getByRole("radio", { name: "Maker Q1" }).click();
  await optimizer.getByRole("radio", { name: "Kein Optimierer" }).click();

  expect(entered).toEqual([{ ids: [20], property: "optimizerType", value: 19 }, { detach: 20 }]);
});
