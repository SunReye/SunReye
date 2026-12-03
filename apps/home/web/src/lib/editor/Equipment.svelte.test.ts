// "+" on the Equipment level (#977, ADR 34): the inverters without an object, each by its device's
// name; one chosen hangs on a wall and is listed by that name. The controller's own cases are
// `equipment.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type PlantDevice, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-28T00:00:00Z", warnings: [] }),
};

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high, then `more`. */
function house(...more: readonly Operation[]): string {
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

  for (const operation of more) engine.apply(operation);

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
  await chooseLevel("Geräte");

  const adds = page.getByRole("region", { name: "Gerät hinzufügen" });

  await expect.element(adds.getByRole("button", { name: "Balkon Wechselrichter" })).toBeVisible();
  await userEvent.click(adds.getByRole("button", { name: "Deye SUN-10K Wechselrichter" }));
  // Picked, named by its role; back to the level, its role on the row and its device beside.
  await expect.element(page.getByRole("heading", { name: "Wechselrichter" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Geräte", exact: true }));

  await expect
    .element(
      page.getByRole("list").getByRole("button", { name: /^Wechselrichter\b.*Deye SUN-10K/u }),
    )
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
  await chooseLevel("Geräte");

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

/** Device 7's inverter on the south wall, 5 m along it: object 13. */
const HUNG: Operation = {
  op: "add",
  object: { kind: "equipment", equipment: "inverter", device: 7 },
  place: { part: 2, edge: 8, offset: 5 },
};

async function opened(document: string, plant: readonly PlantDevice[]): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document,
    plant,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await chooseLevel("Geräte");
}

test("an inverter's page shows its device, offers no other, and is removed by its ⋯", async () => {
  await opened(house(HUNG), PLANT);
  await userEvent.click(page.getByRole("list").getByRole("button", { name: /^Wechselrichter\b/u }));

  const one = page.getByRole("region", { name: "Gerät", exact: true });

  await expect.element(one.getByText("Deye SUN-10K")).toBeVisible();
  await expect.element(page.getByRole("combobox")).not.toBeInTheDocument();
  await expect.element(one.getByRole("button", { name: "Löschen" })).not.toBeInTheDocument();
  // Its wall and its place along it are said, read only.
  await expect.element(page.getByText("Südwand · 10,00 m")).toBeVisible();
  await expect.element(page.getByText("5,00 m")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));
  await userEvent.click(page.getByRole("menuitem", { name: /^Löschen/u }));

  // One undo step took it out: its device is offered again.
  await expect
    .element(
      page
        .getByRole("region", { name: "Gerät hinzufügen" })
        .getByRole("button", { name: /Deye SUN-10K/u }),
    )
    .toBeVisible();
});

test("one on the ground has the same page: its device and its ⋯ (#981)", async () => {
  const stood: Operation = {
    op: "add",
    object: { kind: "equipment", equipment: "inverter", device: 7 },
    place: { ground: [8, 8] },
  };

  await opened(house(stood), PLANT);
  await userEvent.click(page.getByRole("list").getByRole("button", { name: /^Wechselrichter\b/u }));

  const one = page.getByRole("region", { name: "Gerät", exact: true });

  await expect.element(one.getByText("Deye SUN-10K")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Mehr" })).toBeVisible();
});

test("the grid object is listed by its name and its page has no device and no removal (#983)", async () => {
  await opened(house(), PLANT);
  await userEvent.click(page.getByRole("list").getByRole("button", { name: "Netzanschluss" }));

  await expect.element(page.getByRole("heading", { name: "Netzanschluss" })).toBeVisible();
  await expect
    .element(page.getByRole("region", { name: "Gerät", exact: true }))
    .not.toBeInTheDocument();
  await expect.element(page.getByRole("button", { name: "Löschen" })).not.toBeInTheDocument();
});

test("an inverter that needs a new place says so in its list row and on its page", async () => {
  await opened(house(HUNG, { op: "insertPoint", edge: 8, offset: 5.2 }), PLANT);

  await expect.element(page.getByText("Braucht einen neuen Platz.")).toBeVisible();
  await userEvent.click(page.getByRole("list").getByRole("button", { name: /Deye SUN-10K/u }));
  await expect.element(page.getByRole("status")).toHaveTextContent("Braucht einen neuen Platz.");
});

test("an inverter whose device the host no longer hands over is listed as gone and deleted from its row (#1017)", async () => {
  await opened(house(HUNG), []);

  const row = page.getByRole("list");

  await expect.element(row.getByText("Gerät nicht mehr vorhanden.")).toBeVisible();
  await userEvent.click(row.getByRole("button", { name: "Löschen", exact: true }));
  // Only the grid object stays (#983).
  await expect.element(row.getByText("Gerät nicht mehr vorhanden.")).not.toBeInTheDocument();
  await expect.element(row.getByRole("button", { name: "Netzanschluss" })).toBeVisible();
});

test("a device's long model name gives way to its role on the list row", async () => {
  await opened(house(HUNG), [
    { id: 7, name: "SUN-15K-SG05LP3-EU-SM2 Hybrid", kinds: ["inverter"] },
  ]);

  const row = page.getByRole("button", { name: /^Wechselrichter\b.*SUN-15K/u });

  await expect.element(row).toBeVisible();
  await expect
    .poll(() => {
      const role = row.getByText("Wechselrichter", { exact: true }).element();
      const text = document.createRange();

      text.selectNodeContents(role);

      // Sub-pixel: a fraction of a pixel short already draws the ellipsis.
      return text.getBoundingClientRect().width <= role.getBoundingClientRect().width;
    })
    .toBe(true);
});
