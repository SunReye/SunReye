// The modules in no string on the Strings level (ADR 35 *The Strings level*, #960, #1027): counted
// and selected under "Ohne String", listed by roof face, railing side or rack field with how many,
// and auto-stringing under them, one undo step each.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorUnwired from "../../../../../../packages/builder/src/editor/EditorUnwired.svelte";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";

const WIRING: Wiring = {
  inverters: [],
  onNoInput: [],
  strings: [],
  devices: [],
  types: [],
  unwired: [],
  unwiredFaces: [],
  unstrungOptimizers: [],
  circuits: [],
  unwiredMicroInverters: [],
};

/** The foot rendered over `wiring`, and the actions it asked for. */
function rendered(wiring: Wiring) {
  const acted: string[] = [];

  const shown = render(EditorUnwired, {
    wiring,
    onact: (action: string) => {
      acted.push(action);
    },
  });

  return { acted, shown };
}

test("the modules in no string are counted and selected, and listed by roof face with auto-stringing under them", async () => {
  const { acted, shown } = rendered({
    ...WIRING,
    unwired: [15, 16, 17, 18, 19],
    unwiredFaces: [
      { on: 11, number: 1, modules: 3 },
      { on: 13, rackField: true, number: 2, modules: 2 },
    ],
  });

  await shown;
  await expect.element(page.getByRole("heading", { name: "Ohne String" })).toBeVisible();
  await expect.element(page.getByText("Dachfläche 1", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Aufständerung 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "5 Module ohne String" }).click();
  await page
    .getByRole("button", { name: "Dachfläche 1 automatisch verdrahten (3 Module)" })
    .click();

  await page
    .getByRole("button", { name: "Aufständerung 2 automatisch verdrahten (2 Module)" })
    .click();

  expect(acted).toEqual(["wire.unwired", "wire.auto.11", "wire.auto.13"]);
});

test("one roof face holding modules in no string offers Automatisch verdrahten under it", async () => {
  const { acted, shown } = rendered({
    ...WIRING,
    unwired: [15, 16, 17],
    unwiredFaces: [{ on: 11, number: 1, modules: 3 }],
  });

  await shown;
  await page.getByRole("button", { name: "Automatisch verdrahten", exact: true }).click();

  expect(acted).toEqual(["wire.auto.11"]);
});
