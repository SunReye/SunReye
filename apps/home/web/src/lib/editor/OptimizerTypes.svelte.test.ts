// The Modules level's optimizer types (#969): one entered by hand, field by field, added by value;
// one left incomplete marks what it lacks. The controller's own cases are `optimizers.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorOptimizerTypes from "../../../../../../packages/builder/src/editor/EditorOptimizerTypes.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import { optimizer } from "./modules.harness.ts";

const TEXTS = [
  ["Hersteller", "Maker"],
  ["Modell", "P2"],
  ["Max. Eingangsspannung (V)", "125"],
  ["Max. Eingangsstrom (A)", "14,5"],
  ["Max. Eingangsleistung (W)", "900"],
  ["Max. Ausgangsspannung (V)", "80"],
  ["Max. Ausgangsstrom (A)", "15"],
] as const;

test("an optimizer type entered by hand is added by value, once nothing it needs is missing", async () => {
  const entered: Entry[] = [];

  await render(EditorOptimizerTypes, {
    types: [],
    library: [],
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: "Von Hand eingeben" }).click();

  // One after another: fills at once race for the focus and type into each other's fields.
  await TEXTS.reduce(
    (before: Readonly<Promise<void>>, [label, value]) =>
      before.then(() => page.getByLabelText(label).fill(value)),
    Promise.resolve(),
  );

  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.getByRole("radio", { name: "Ab- und aufwärts" }).click();
  await page.getByRole("radio", { name: "In Reihe" }).click();
  await page.getByRole("button", { name: "Typ hinzufügen" }).click();

  // The efficiency is still missing.
  await expect
    .element(page.getByLabelText("Wirkungsgrad (%)"))
    .toHaveAttribute("aria-invalid", "true");
  expect(entered).toEqual([]);

  await page.getByLabelText("Wirkungsgrad (%)").fill("98,8");
  await page.getByRole("button", { name: "Typ hinzufügen" }).click();

  expect(entered).toEqual([{ optimizerType: optimizer("P2", 2) }]);
});
