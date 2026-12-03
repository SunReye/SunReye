// Optimizers and micro-inverters from the menu and a module's page (#969, #971): the menu names
// each type it attaches and offers taking one off; a module's page attaches one, changes its type
// or takes it off. The controller's own cases are `optimizers.test.ts` and
// `micro-inverters.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorModules from "../../../../../../packages/builder/src/editor/EditorModules.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import Harness from "./menu.harness.svelte";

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

const MICRO_TYPES = [
  { id: 21, name: "Maker M1", served: 1 },
  { id: 22, name: "Maker N1", served: 1 },
];

/** EditorModules on module 15, its devices as `devices`, noting what it enters. */
async function modulePage(held: {
  readonly optimizer?: { readonly device: number; readonly type: number };
  readonly microInverter?: { readonly device: number; readonly type: number };
}): Promise<Entry[]> {
  const entered: Entry[] = [];

  await render(EditorModules, {
    one: MODULE,
    types: [],
    fill: undefined,
    laying: { orientation: "portrait", gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
    restring: undefined,
    devices: {
      optimizer: { ...held.optimizer, types: held.microInverter === undefined ? TYPES : [] },
      microInverter: {
        ...held.microInverter,
        types: held.optimizer === undefined ? MICRO_TYPES : [],
      },
    },
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
    onact: () => {},
  });

  return entered;
}

test("the menu attaches each optimizer type by its name, and takes one off", async () => {
  const acted: string[] = [];

  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [{ action: "optimizer.attach.19", name: "Maker P2" }, { action: "optimizer.detach" }],
    },
    onact: (action: string) => {
      acted.push(action);
    },
  });

  await page.getByRole("menuitem", { name: /^Optimierer$/u }).click();
  await page.getByRole("menuitem", { name: "Maker P2" }).click();
  await page.getByRole("menuitem", { name: /^Optimierer$/u }).click();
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
  const entered = await modulePage({ optimizer: { device: 20, type: 18 } });
  const optimizer = page.getByRole("group", { name: "Optimierer" });

  await optimizer.getByRole("radio", { name: "Maker Q1" }).click();
  await optimizer.getByRole("radio", { name: "Kein Optimierer" }).click();

  expect(entered).toEqual([{ ids: [20], property: "optimizerType", value: 19 }, { detach: 20 }]);
});

test("the menu attaches each micro-inverter type by its name, and takes one off", async () => {
  const acted: string[] = [];

  await render(Harness, {
    menu: {
      at: [20, 20],
      items: [
        { action: "microInverter.attach.21", name: "Maker M2" },
        { action: "microInverter.detach" },
      ],
    },
    onact: (action: string) => {
      acted.push(action);
    },
  });

  await page.getByRole("menuitem", { name: /^Mikrowechselrichter$/u }).click();
  await page.getByRole("menuitem", { name: "Maker M2" }).click();
  await page.getByRole("menuitem", { name: /^Mikrowechselrichter$/u }).click();
  await page.getByRole("menuitem", { name: "Mikrowechselrichter entfernen" }).click();

  expect(acted).toEqual(["microInverter.attach.21", "microInverter.detach"]);
});

test("a module's page offers both kinds of device while it has none", async () => {
  const entered = await modulePage({});

  await page
    .getByRole("group", { name: "Mikrowechselrichter" })
    .getByRole("radio", { name: "Maker M1" })
    .click();

  expect(entered).toEqual([{ attach: [15], type: 21 }]);
  await expect.element(page.getByRole("group", { name: "Optimierer" })).toBeVisible();
});

test("a module's page changes its micro-inverter's type, or takes it off, and offers no optimizer", async () => {
  const entered = await modulePage({ microInverter: { device: 23, type: 21 } });
  const micro = page.getByRole("group", { name: "Mikrowechselrichter" });

  await micro.getByRole("radio", { name: "Maker N1" }).click();
  await micro.getByRole("radio", { name: "Kein Mikrowechselrichter" }).click();

  expect(entered).toEqual([
    { ids: [23], property: "microInverterType", value: 22 },
    { detach: 23 },
  ]);
  expect(page.getByRole("group", { name: "Optimierer" }).elements()).toHaveLength(0);
});

test("a module's page says its place in its string, read only, and has no removal of its own", async () => {
  await render(EditorModules, {
    one: MODULE,
    types: [],
    fill: undefined,
    laying: { orientation: "portrait", gap: 0.02, alignment: "lowerLeft", keepOut: 0 },
    restring: { string: 22, place: { at: 2, of: 12 }, strings: [{ id: 22, name: "Nord" }] },
    devices: undefined,
    onenter: () => {},
    onact: () => {},
  });

  await expect.element(page.getByText("Platz im String")).toBeVisible();
  await expect.element(page.getByText("2 von 12")).toBeVisible();
  await expect.element(page.getByRole("button", { name: /entfernen/iu })).not.toBeInTheDocument();
  await expect.element(page.getByRole("spinbutton")).not.toBeInTheDocument();
});
