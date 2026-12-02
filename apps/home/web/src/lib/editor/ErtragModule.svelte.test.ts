// A module picked on the Ertrag level (ADR 37, #1000): its energy over the year and each of its
// losses by its German name, in the chain's order, beam and diffuse shading and the horizon each
// apart; one that makes nothing says so. The controller's cases are `ertrag.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- answers are read in place. */
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fetchWasm } from "@sunreye/builder/editor";
import type { YearResults } from "@sunreye/scene";
import EditorErtragModule from "../../../../../../packages/builder/src/editor/EditorErtragModule.svelte";
import { houseOn, RUN } from "../results/house.harness.ts";

const wasm = await fetchWasm();

function year(): YearResults {
  const ran = houseOn(wasm).year(RUN);

  if ("refused" in ran) throw new TypeError(ran.refused.code);

  return ran;
}

test("a picked module shows its energy and its losses by name, in the chain's order", async () => {
  const answer = year();
  const module = answer.modules.find(({ id }) => id === 15);

  await render(EditorErtragModule, { id: 15, year: { answer, stale: false } });

  await expect.element(page.getByText("Ertrag im Jahr")).toBeVisible();
  await expect
    .element(
      page.getByText(
        `${new Intl.NumberFormat("de", { maximumFractionDigits: 0 }).format((module?.energy ?? 0) / 1000)} kWh`,
        { exact: true },
      ),
    )
    .toBeVisible();

  const names = page
    .getByRole("term")
    .elements()
    .map((term) => term.textContent.trim());

  expect(names).toEqual([
    "Verschattung direkt",
    "Verschattung diffus",
    "Einfallswinkel",
    "Einstrahlungsniveau",
    "Temperatur",
    "Fehlanpassung",
    "MPPT-Grenzen",
    "Wechselrichter-Wirkungsgrad",
    "Kappung am Wechselrichter",
  ]);
});

test("a module that makes nothing says so, and none picked before an answer shows nothing", async () => {
  const screen = await render(EditorErtragModule, {
    id: 17,
    year: { answer: year(), stale: true },
  });

  await expect
    .element(page.getByText("Erzeugt nichts: nicht verdrahtet oder ohne Leistung."))
    .toBeVisible();
  await expect.element(page.getByText("veraltet")).toBeVisible();

  await screen.rerender({ id: 15, year: undefined });

  await expect.element(page.getByText("Ertrag im Jahr")).not.toBeInTheDocument();
  await expect.element(page.getByText("Wird berechnet …")).toBeVisible();
});
