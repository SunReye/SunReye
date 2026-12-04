// The Modules level's module types (#957): a document type can be deleted, or a library type
// added by value from the picker. The controller's own cases are
// `module-inspector.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor } from "@sunreye/builder/editor";
import { finish } from "../motion/animations.harness.ts";
import { applyChoice, chooseLevel, keeping, stored, wasm } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { DATASHEET } from "./modules.harness.ts";

const OTHER = { ...DATASHEET, name: "AIKO-A440-MAH54Dw" };

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.viewport(414, 896);
});

test("the full catalogue leaves the stacked inspector visible and restores its size after adding", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await page.viewport(390, 844);
  await render(Editor, {
    wasm,
    document: stored(),
    store: keeping(),
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    library: [
      ...Array.from({ length: 16 }, (_, index) => ({ ...OTHER, name: `Test module ${index}` })),
      OTHER,
    ],
    refusal: (code: string) => code,
  });
  await chooseLevel("Module");

  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });
  const modals = page.getByRole("dialog", { name: "Modultyp hinzufügen" });

  await grip.click();
  await finish();

  const inspector = page.getByRole("complementary").element();
  const original = inspector.getBoundingClientRect();

  await page.getByRole("button", { name: "Modultyp hinzufügen" }).click();
  await expect.element(modals).toBeVisible();
  await finish();

  expect(inspector.getBoundingClientRect().width).toBeCloseTo(original.width, 0);
  expect(inspector.getBoundingClientRect().top).toBeCloseTo(original.top, 0);
  expect(modals.element().getBoundingClientRect().top).toBeGreaterThan(
    inspector.getBoundingClientRect().top + 8,
  );

  await applyChoice("Modultyp hinzufügen", OTHER.name);

  await expect.element(modals).not.toBeInTheDocument();
  await finish();
  expect(inspector.getBoundingClientRect().width).toBeCloseTo(original.width, 0);
  expect(inspector.getBoundingClientRect().top).toBeCloseTo(original.top, 0);
  await expect.element(grip).toHaveAttribute("aria-expanded", "true");
  await expect.element(page.getByRole("button", { name: `${OTHER.name} löschen` })).toBeVisible();
});

const FIELDS = [
  ["Modell", "Eigenes Modul"],
  ["Nennleistung (W)", "800"],
  ["MPP-Spannung (V)", "34,5"],
  ["MPP-Strom (A)", "13,05"],
  ["Leerlaufspannung (V)", "40,94"],
  ["Kurzschlussstrom (A)", "14,12"],
  ["Temperaturkoeffizient Pmax (%/K)", "-0,26"],
  ["Temperaturkoeffizient Voc (%/K)", "-0,22"],
  ["Temperaturkoeffizient Isc (%/K)", "0,05"],
  ["Breite (mm)", "1134"],
  ["Höhe (mm)", "1757"],
  ["Bypassdioden", "3"],
] as const;

test("a custom module is validated and added to the document from the mobile drawer", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await page.viewport(390, 844);
  await render(Editor, {
    wasm,
    document: stored(),
    store: keeping(),
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    library: [OTHER],
    refusal: (code: string) => code,
  });
  await chooseLevel("Module");
  await page.getByRole("button", { name: "Inspektor aufziehen" }).click();
  await finish();

  const inspector = page.getByRole("complementary").element();
  const top = inspector.getBoundingClientRect().top;
  const picker = page.getByRole("dialog", { name: "Modultyp hinzufügen" });

  await page.getByRole("button", { name: "Modultyp hinzufügen" }).click();
  await page.getByRole("button", { name: "Von Hand eingeben" }).click();
  await expect.element(picker).toHaveAttribute("data-slot", "drawer-content");
  expect(inspector.getBoundingClientRect().top).toBeCloseTo(top, 0);

  for (const [label, value] of FIELDS) {
    // oxlint-disable-next-line no-await-in-loop -- each field takes focus in turn.
    await picker.getByLabelText(label, { exact: true }).fill(value);
  }

  await picker.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();
  await expect.element(picker.getByRole("alert")).toBeVisible();
  await expect
    .element(picker.getByLabelText("Modell", { exact: true }))
    .toHaveValue("Eigenes Modul");

  await picker.getByLabelText("Nennleistung (W)", { exact: true }).fill("450");
  await picker.getByRole("button", { name: "Typ hinzufügen", exact: true }).click();
  await finish(() => picker.query() === null);
  await expect.element(page.getByRole("button", { name: "Eigenes Modul löschen" })).toBeVisible();
});
