// The Modules level's optimizer types (#969): one entered by hand, field by field, added by value;
// one left incomplete marks what it lacks. The controller's own cases are `optimizers.test.ts`.
import "../../app.css";
import type { MicroInverterType, OptimizerType } from "@sunreye/scene";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorDeviceTypes from "../../../../../../packages/builder/src/editor/EditorDeviceTypes.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import {
  MICRO_INVERTER_FORM,
  OPTIMIZER_FORM,
} from "../../../../../../packages/builder/src/editor/type-forms.ts";
import { microInverter, optimizer } from "./modules.harness.ts";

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

  await render(EditorDeviceTypes<OptimizerType>, {
    title: "Optimierer-Typen",
    none: "Noch kein Optimierer-Typ.",
    types: [],
    library: [],
    form: OPTIMIZER_FORM,
    entry: (optimizerType: OptimizerType) => ({ optimizerType }),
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

const MICRO_TEXTS = [
  ["Hersteller", "Maker"],
  ["Modell", "M2"],
  ["MPP-Bereich von (je Eingang) (V)", "16"],
  ["MPP-Bereich bis (je Eingang) (V)", "60"],
  ["Startspannung (je Eingang) (V)", "22"],
  ["Max. Eingangsspannung (je Eingang) (V)", "65"],
  ["Max. Eingangsstrom (je Eingang) (A)", "14"],
  ["AC-Nennleistung (W)", "800"],
  ["Höchstzahl an einem AC-Kreis", "5"],
] as const;

test("a micro-inverter type entered by hand is added by value, its input block for each module served", async () => {
  const entered: Entry[] = [];

  await render(EditorDeviceTypes<MicroInverterType>, {
    title: "Mikrowechselrichter-Typen",
    none: "Noch kein Mikrowechselrichter-Typ.",
    types: [],
    library: [],
    form: MICRO_INVERTER_FORM,
    entry: (microInverterType: MicroInverterType) => ({ microInverterType }),
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: "Von Hand eingeben" }).click();
  await MICRO_TEXTS.reduce(
    (before: Readonly<Promise<void>>, [label, value]) =>
      before.then(() => page.getByLabelText(label).fill(value)),
    Promise.resolve(),
  );
  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.getByRole("radio", { name: "Je eigenes MPP-Tracking" }).click();
  await page.getByRole("button", { name: "Typ hinzufügen" }).click();

  // The efficiency is still missing.
  await expect
    .element(page.getByLabelText("Wirkungsgrad (%)"))
    .toHaveAttribute("aria-invalid", "true");
  expect(entered).toEqual([]);

  await page.getByLabelText("Wirkungsgrad (%)").fill("96,5");
  await page.getByRole("button", { name: "Typ hinzufügen" }).click();

  expect(entered).toEqual([{ microInverterType: microInverter("M2", 2) }]);
});
