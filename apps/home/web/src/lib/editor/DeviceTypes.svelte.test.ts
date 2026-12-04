// The Modules level's optimizer types (#969): one entered by hand, field by field, added by value;
// one left incomplete marks what it lacks. The controller's own cases are `optimizers.test.ts`.
import "../../app.css";
import type { Datasheet, MicroInverterType, OptimizerType } from "@sunreye/scene";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { applyChoice, selectChoice } from "../components/choice-picker.harness.ts";
import { render } from "vitest-browser-svelte";
import EditorTypes from "../../../../../../packages/builder/src/editor/EditorTypes.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import {
  MICRO_INVERTER_FORM,
  MODULE_FORM,
  OPTIMIZER_FORM,
} from "../../../../../../packages/builder/src/editor/type-forms.ts";
import { DATASHEET, microInverter, optimizer } from "./modules.harness.ts";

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

  await render(EditorTypes<OptimizerType>, {
    title: "Optimierer-Typen",
    add: "Optimierer-Typ hinzufügen",
    none: "Noch kein Optimierer-Typ.",
    types: [],
    options: [],
    form: OPTIMIZER_FORM,
    entry: (optimizerType: OptimizerType) => ({ optimizerType }),
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: "Optimierer-Typ hinzufügen" }).click();

  // One after another: fills at once race for the focus and type into each other's fields.
  await TEXTS.reduce(
    (before: Readonly<Promise<void>>, [label, value]) =>
      before.then(() => page.getByLabelText(label).fill(value)),
    Promise.resolve(),
  );

  await selectChoice("Versorgte Module", "2");
  await selectChoice("Wandlung", "Ab- und aufwärts");
  await selectChoice("Eingänge", "In Reihe");
  await page.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();

  // The efficiency is still missing.
  await expect
    .element(page.getByLabelText("Wirkungsgrad (%)"))
    .toHaveAttribute("aria-invalid", "true");
  expect(entered).toEqual([]);

  await page.getByLabelText("Wirkungsgrad (%)").fill("98,8");
  await page.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();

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

  await render(EditorTypes<MicroInverterType>, {
    title: "Mikrowechselrichter-Typen",
    add: "Mikrowechselrichter-Typ hinzufügen",
    none: "Noch kein Mikrowechselrichter-Typ.",
    types: [],
    options: [],
    form: MICRO_INVERTER_FORM,
    entry: (microInverterType: MicroInverterType) => ({ microInverterType }),
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: "Mikrowechselrichter-Typ hinzufügen" }).click();
  await MICRO_TEXTS.reduce(
    (before: Readonly<Promise<void>>, [label, value]) =>
      before.then(() => page.getByLabelText(label).fill(value)),
    Promise.resolve(),
  );
  await selectChoice("Versorgte Module", "2");
  await selectChoice("Eingänge", "Je eigenes MPP-Tracking");
  await page.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();

  // The efficiency is still missing.
  await expect
    .element(page.getByLabelText("Wirkungsgrad (%)"))
    .toHaveAttribute("aria-invalid", "true");
  expect(entered).toEqual([]);

  await page.getByLabelText("Wirkungsgrad (%)").fill("96,5");
  await page.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();

  expect(entered).toEqual([{ microInverterType: microInverter("M2", 2) }]);
});

test("an optimizer in the catalogue is picked in a desktop dialog", async () => {
  const offered = optimizer("P2", 2);
  const added: Entry[] = [];
  const add = "Optimierer-Typ hinzufügen";

  await render(EditorTypes<OptimizerType>, {
    title: "Optimierer-Typen",
    add,
    none: "Noch kein Optimierer-Typ.",
    types: [],
    options: [{ value: offered, label: "Maker P2" }],
    form: OPTIMIZER_FORM,
    entry: (optimizerType: OptimizerType) => ({ optimizerType }),
    onenter: (entry: Entry) => {
      added.push(entry);
    },
  });

  await page.getByRole("button", { name: add }).click();
  await expect
    .element(page.getByRole("dialog", { name: add }))
    .toHaveAttribute("data-slot", "dialog-content");
  await applyChoice(add, "Maker P2");
  expect(added).toEqual([{ optimizerType: offered }]);
});

const OTHER = { ...DATASHEET, name: "AIKO-A440-MAH54Dw" };

test("the module type library opens only when asked and closes after an add", async () => {
  const entered: Entry[] = [];

  await render(EditorTypes<Datasheet>, {
    title: "Modultypen",
    add: "Modultyp hinzufügen",
    none: "Noch kein Modultyp.",
    types: [{ id: 13, name: DATASHEET.name }],
    options: [{ value: OTHER, label: OTHER.name }],
    form: MODULE_FORM,
    entry: (moduleType: Datasheet) => ({ moduleType }),
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  const option = page.getByRole("spinbutton", { name: "Modultyp hinzufügen" });
  const picker = page.getByRole("dialog", { name: "Modultyp hinzufügen" });

  await expect.element(option).not.toBeInTheDocument();
  await page.getByRole("button", { name: `${DATASHEET.name} löschen` }).click();
  await page.getByRole("button", { name: "Modultyp hinzufügen" }).click();
  await expect.element(picker).toHaveAttribute("data-slot", "dialog-content");
  await applyChoice("Modultyp hinzufügen", OTHER.name);

  await expect.element(picker).not.toBeInTheDocument();
  expect(entered).toEqual([{ deleteType: 13 }, { moduleType: OTHER }]);
});
