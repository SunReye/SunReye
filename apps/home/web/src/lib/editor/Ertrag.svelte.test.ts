// The Ertrag level's page (ADR 31, ADR 37, #1000): "wird berechnet" before the first answer or
// the host's note where it has no run, then the modules' loss legend and the loss chain of the
// plant and of each inverter, kept and marked "veraltet" while edits have come since. The tint
// itself is `module-loss.test.ts`; the controller's cases are `ertrag.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers are read in place. */
import "../../app.css";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/editor";
import type { YearResults } from "@sunreye/scene";
import EditorErtrag from "../../../../../../packages/builder/src/editor/EditorErtrag.svelte";
import { noteContext } from "../../../../../../packages/builder/src/editor/ertrag-note.ts";
import { houseOn, RUN } from "../results/house.harness.ts";

const wasm = await fetchWasm();

/** The house's year: two modules on micro-inverters 19 and 20, a third unwired. */
function year(): YearResults {
  const ran = houseOn(wasm).year(RUN);

  if ("refused" in ran) throw new TypeError(ran.refused.code);

  return ran;
}

test("before the first answer the page says it computes, and the host's note where it has no run", async () => {
  const screen = await render(EditorErtrag, { results: { running: false } });

  await expect.element(page.getByRole("status")).toHaveTextContent("Wird berechnet …");

  await screen.unmount();
  await render(EditorErtrag, {
    props: { results: undefined },
    context: noteContext("Ohne Standort kein Ertrag."),
  });

  await expect.element(page.getByText("Ohne Standort kein Ertrag.")).toBeVisible();
  await expect.element(page.getByText("Wird berechnet …")).not.toBeInTheDocument();
});

test("a host that runs no results, as for a viewer, is never told the page computes", async () => {
  await render(EditorErtrag, { results: undefined });

  await expect.element(page.getByText("Wird berechnet …")).not.toBeInTheDocument();
});

test("an answer shows the loss legend and the plant's chain, from the planes to AC, a gain marked", async () => {
  await render(EditorErtrag, {
    results: { running: false, year: { answer: year(), stale: false } },
  });

  await expect.element(page.getByText("Verlust je Modul")).toBeVisible();
  await expect.element(page.getByText("erzeugt nichts")).toBeVisible();
  await expect.element(page.getByText("Einstrahlung auf die Modulebenen")).toBeVisible();
  await expect.element(page.getByText("Wechselrichter-Wirkungsgrad")).toBeVisible();
  await expect.element(page.getByText("Wechselstrom (AC)")).toBeVisible();
  await expect.element(page.getByText("Horizont")).not.toBeInTheDocument();
  // Brighter than at standard conditions: the irradiance level gains.
  await expect.element(page.getByText(/^\+\d[\d,.]* kWh/u)).toBeVisible();
  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
});

test("each inverter's chain is offered beside the plant's", async () => {
  const answer = year();
  const [first] = answer.microInverters;

  await render(EditorErtrag, { results: { running: false, year: { answer, stale: false } } });

  await userEvent.click(page.getByText("Mikrowechselrichter 1"));

  await expect.element(page.getByRole("radio", { name: "Mikrowechselrichter 1" })).toBeChecked();

  const delivered = new Intl.NumberFormat("de", { maximumFractionDigits: 0 }).format(
    (first?.chain?.steps.at(-1)?.after.total ?? 0) / 1000,
  );

  await expect.element(page.getByText(`${delivered} kWh`, { exact: true })).toBeVisible();
});

test("an answer stays while edits have come since, marked veraltet; a refusal and a failure say so", async () => {
  const screen = await render(EditorErtrag, {
    results: { running: true, year: { answer: year(), stale: true } },
  });

  await expect.element(page.getByRole("status")).toHaveTextContent("veraltet");
  await expect.element(page.getByText("Einstrahlung auf die Modulebenen")).toBeVisible();

  await screen.unmount();

  const refused = await render(EditorErtrag, {
    results: {
      running: false,
      year: { answer: { refused: { code: "invalid_number", ids: [] } }, stale: false },
    },
  });

  await expect
    .element(page.getByText("Für diese Szene lässt sich kein Ertrag berechnen."))
    .toBeVisible();
  // The reason, by its code, in the person's words.
  await expect.element(page.getByText("Dieser Wert geht nicht.")).toBeVisible();

  await refused.unmount();
  await render(EditorErtrag, { results: { running: false, failed: "out of memory" } });

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Die Berechnung ist fehlgeschlagen.");
});

test("at phone width the page fits its column: no row runs past it", async () => {
  await page.viewport(360, 740);

  const { container } = await render(EditorErtrag, {
    results: { running: false, year: { answer: year(), stale: false } },
  });

  await expect.element(page.getByText("Verlustkette")).toBeVisible();

  const wide = [...container.querySelectorAll("*")].filter(
    (element) => element.getBoundingClientRect().right > 360 + 0.5,
  );

  expect(wide.map((element) => element.outerHTML.slice(0, 80))).toEqual([]);
});

/** A year's months of `total` Wh. */
const months = (total: number) => ({ months: Array.from({ length: 12 }, () => total / 12), total });

/** The house's year with two strings answered: 4 610 kWh and 3 420 kWh. */
function stringed(): YearResults {
  return {
    ...year(),
    strings: [
      { id: 21, energy: months(4_610_000) },
      { id: 22, energy: months(3_420_000) },
    ],
  };
}

/** The Strings level's reading of two strings, as the Ertrag page names them. */
const WIRING = {
  strings: [
    { id: 21, name: "String 1", colour: "#3b82f6" },
    { id: 22, name: "String 2", colour: "#22c55e" },
  ].map(({ id, name, colour }) => ({
    id,
    colour,
    values: { kind: "string" as const, name, loss: 0, modules: [] },
  })),
};

test("the plant's page leads with the year's yield, then the losses, then its strings by their yield", async () => {
  const { container } = await render(EditorErtrag, {
    results: { running: false, year: { answer: stringed(), stale: false } },
    wiring: WIRING,
  });

  const order = (text: string) => (container.textContent ?? "").indexOf(text);

  await expect.element(page.getByText("Ertrag im Jahr")).toBeVisible();
  expect(order("Ertrag im Jahr")).toBeLessThan(order("Verlust je Modul"));
  expect(order("Verlust je Modul")).toBeLessThan(order("Verlustkette"));
  expect(order("Verlustkette")).toBeLessThan(order("String 1"));
  await expect.element(page.getByText("4.610 kWh", { exact: true })).toBeVisible();
  await expect.element(page.getByText("3.420 kWh", { exact: true })).toBeVisible();
});

test("a learned correction shows beside its input only where it is not 1", async () => {
  await render(EditorErtrag, {
    results: { running: false, year: { answer: stringed(), stale: false } },
    plant: [{ id: 7, name: "Deye", kinds: ["inverter"] }],
    learned: [
      { device: 7, input: 1, factor: 1.004 },
      { device: 7, input: 2, factor: 0.93 },
    ],
  });

  await expect.element(page.getByText("Deye · Eingang 2")).toBeVisible();
  await expect.element(page.getByText("× 0,93")).toBeVisible();
  await expect.element(page.getByText("Eingang 1")).not.toBeInTheDocument();
});
