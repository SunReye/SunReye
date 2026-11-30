// "+" on the Equipment level (#977, ADR 34): the inverters without an object, each by its device's
// name; one chosen hangs on a wall and is listed by that name. The controller's own cases are
// `equipment.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-28T00:00:00Z", warnings: [] }),
};

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high. */
function house(): string {
  const engine = openEngine(wasm);

  engine.apply({
    op: "placeRoof",
    roof: "satteldach",
    corner: [-5, -4],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 6,
  });

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

const PLANT = [
  { id: 7, name: "Deye SUN-10K", kinds: ["inverter"] },
  { id: 8, name: "Balkon", kinds: ["inverter"] },
] as const;

afterEach(() => {
  localStorage.clear();
});

test("the Equipment level's + hangs an inverter chosen by its device's name, listed by it", async () => {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: house(),
    plant: PLANT,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));

  const adds = page.getByRole("region", { name: "Gerät hinzufügen" });

  await expect.element(adds.getByRole("button", { name: "Balkon Wechselrichter" })).toBeVisible();
  await userEvent.click(adds.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }));
  // Picked, named by its device; back to the level, named on its button.
  await expect.element(page.getByRole("heading", { name: "Deye SUN-10K" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));

  await expect
    .element(page.getByRole("list").getByRole("button", { name: "Deye SUN-10K" }))
    .toBeVisible();
  await expect
    .element(adds.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }))
    .not.toBeInTheDocument();
});

test("a hybrid's device is offered once as an inverter and once as a battery, each named by its kind", async () => {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: house(),
    plant: [{ id: 7, name: "Deye SUN-10K", kinds: ["inverter", "battery"] }],
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));

  const adds = page.getByRole("region", { name: "Gerät hinzufügen" });

  await expect
    .element(adds.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }))
    .toBeVisible();
  await userEvent.click(adds.getByRole("button", { name: "Deye SUN-10K Batteriespeicher" }));
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));

  await expect
    .element(adds.getByRole("button", { name: "Deye SUN-10K Batteriespeicher" }))
    .not.toBeInTheDocument();
  await expect
    .element(adds.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }))
    .toBeVisible();
});
