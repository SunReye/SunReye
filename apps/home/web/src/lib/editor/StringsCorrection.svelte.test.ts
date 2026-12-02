// Each MPPT input's learned correction and its last 30 days beside its strings in the Strings
// group (ADR 17, #1003), as the core stores them. The controller's cases are
// `strings-corrections.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorStrings from "../../../../../../packages/builder/src/editor/EditorStrings.svelte";
import type { Wiring } from "../../../../../../packages/builder/src/editor/strings.ts";

const WIRING: Wiring = {
  inverters: [
    {
      device: 1,
      name: "Deye",
      inputs: [
        {
          input: 1,
          strings: [],
          correction: { factor: 0.9, recent: { measured: 41, modelled: 44 } },
        },
        { input: 2, strings: [], correction: { factor: 1 } },
        { input: 3, strings: [] },
      ],
    },
  ],
  onNoInput: [],
  strings: [],
  devices: [{ id: 1, name: "Deye", inputs: 3 }],
  types: [],
  unwired: [],
  unwiredFaces: [],
  unstrungOptimizers: [],
  circuits: [],
  unwiredMicroInverters: [],
};

const ignored = () => null;

test("an input shows its correction now and its last 30 days measured against the model", async () => {
  await render(EditorStrings, {
    wiring: WIRING,
    onact: ignored,
    onenter: ignored,
    onselect: ignored,
  });

  const first = page.getByRole("group", { name: "Eingang 1" });

  await expect.element(first.getByText("Korrektur × 0,90")).toBeVisible();
  await expect.element(first.getByText("30 Tage: 41 von 44 kWh (−6,8 %)")).toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Eingang 2" }).getByText("Korrektur × 1,00"))
    .toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Eingang 2" }).getByText(/30 Tage/u))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("group", { name: "Eingang 3" }).getByText(/Korrektur/u))
    .not.toBeInTheDocument();
});
