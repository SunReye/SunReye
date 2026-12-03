// A string's page (ADR 35 *The Strings level*, amended 2026-12-02, #1027): its name, inverter,
// input and losses, each one undo step, its cold voltage against its input's maximum, and its
// modules in order by roof face. The controller's cases are `string-page.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorStringPage from "../../../../../../packages/builder/src/editor/EditorStringPage.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";

const SOUTH = {
  id: 3,
  colour: "var(--chart-1)",
  count: 12,
  values: {
    kind: "string",
    name: "Süd",
    device: 1,
    input: 1,
    loss: 1,
    modules: [15, 16, 17, 18, 19, 20, 30, 31, 32, 33, 34, 35],
    coldVoltage: 612.4,
  },
} as const;

const WIRING: Wiring = {
  inverters: [{ device: 1, name: "Deye", inputs: [{ input: 1, strings: [SOUTH] }] }],
  onNoInput: [],
  strings: [SOUTH],
  devices: [{ id: 1, name: "Deye", inputs: 2 }],
  types: [],
  unwired: [],
  unwiredFaces: [],
  unstrungOptimizers: [],
  circuits: [],
  unwiredMicroInverters: [],
  picked: 3,
  page: {
    id: 3,
    coldVoltage: 612.4,
    maxVoltage: 800,
    runs: [
      { from: 1, to: 6, on: 11, number: 2 },
      { from: 7, to: 12, on: 13, rackField: true, number: 1 },
    ],
  },
};

function rendered(wiring: Wiring) {
  const entered: Entry[] = [];

  const shown = render(EditorStringPage, {
    wiring,
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  return { entered, shown };
}

test("a string's page reads its cold voltage against its input's maximum and its modules in order", async () => {
  await rendered(WIRING).shown;

  await expect.element(page.getByText("612 V von 800 V")).toBeVisible();
  await expect.element(page.getByText("1 – 6")).toBeVisible();
  await expect.element(page.getByText("Dachfläche 2")).toBeVisible();
  await expect.element(page.getByText("7 – 12")).toBeVisible();
  await expect.element(page.getByText("Aufständerung 1")).toBeVisible();
  // Its deletion is the menu's: no verb stands in the body.
  await expect.element(page.getByRole("button", { name: "Süd löschen" })).not.toBeInTheDocument();
});

test("a string's name is typed on its page, one undo step", async () => {
  const { entered, shown } = rendered(WIRING);

  await shown;
  await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Süddach");
  await userEvent.keyboard("{Tab}");

  expect(entered).toEqual([{ ids: [3], property: "name", value: "Süddach" }]);
});

test("a string over its input's maximum says so in red", async () => {
  await rendered({ ...WIRING, page: { ...WIRING.page, id: 3, runs: [], coldVoltage: 835.3 } })
    .shown;

  await expect.element(page.getByText("835 V von 800 V")).toHaveClass(/text-destructive/u);
});
