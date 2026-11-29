// The Strings level (#959): each inverter's inputs, an input without a string saying so, a string
// on no input under "Ohne Eingang"; a string added, opened and deleted from its buttons. The
// controller's own cases are `strings.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorStrings from "../../../../../../packages/builder/src/editor/EditorStrings.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";

const SOUTH = {
  id: 3,
  colour: "var(--chart-1)",
  count: 16,
  values: { kind: "string", name: "Süd", device: 1, input: 1, loss: 0, count: 16, modules: [] },
} as const;

const NEW = {
  id: 4,
  colour: "var(--chart-2)",
  values: { kind: "string", name: "Neu", loss: 0, modules: [] },
} as const;

const WIRING: Wiring = {
  inverters: [
    {
      device: 1,
      name: "Deye",
      inputs: [
        { input: 1, strings: [SOUTH] },
        { input: 2, strings: [] },
      ],
    },
  ],
  unwired: [NEW],
  strings: [SOUTH, NEW],
  devices: [{ id: 1, name: "Deye", inputs: 2 }],
  types: [],
};

test("each input lists its strings or says it has none, and a string on no input lists apart", async () => {
  const entered: Entry[] = [];

  await render(EditorStrings, {
    wiring: WIRING,
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await expect.element(page.getByRole("heading", { name: "Eingang 1" })).toBeVisible();
  await expect.element(page.getByText("Kein String")).toBeVisible();
  await expect.element(page.getByRole("heading", { name: "Ohne Eingang" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Süd 16 Module" })).toBeVisible();
  expect(entered).toEqual([]);
});

test("a string is added, opened and deleted from its buttons", async () => {
  const entered: Entry[] = [];

  await render(EditorStrings, {
    wiring: WIRING,
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: "String hinzufügen" }).click();
  await page.getByRole("button", { name: "Neu" }).click();
  await page.getByRole("button", { name: "Neu löschen" }).click();

  expect(entered).toEqual([{ addString: "String 3" }, { deleteString: 4 }]);
});
