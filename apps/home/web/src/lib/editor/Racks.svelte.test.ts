// A rack field in the inspector (#988, ADR 35 *Racks*): picked from the Modules level, its
// recipe is chosen, its rows single or back to back, and a place left out is brought back. The
// controller's own cases are `racks.test.ts` and `rack-life.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { TYPED } from "./modules.harness.ts";

const wasm = await fetchWasm();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-01T00:00:00Z", warnings: [] }),
};

/** A Flachdach 10 m by 8 m with the usual rack field, 13, its second module, 15, left out. */
function racked(): string {
  const engine = openEngine(wasm);

  const operations: readonly Operation[] = [
    {
      op: "placeRoof",
      roof: "flachdach",
      corner: [0, 0],
      width: 10,
      depth: 8,
      eaveHeight: 3,
      top: 7,
    },
    TYPED,
    { op: "add", object: { kind: "rackField" }, place: { part: 2, face: 11, centre: [5, 4] } },
    { op: "delete", ids: [15] },
  ];

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

async function opened(): Promise<void> {
  keepOpening();
  await page.viewport(1280, 800);
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: racked(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Aufständerung 1" }));
}

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

const choice = (group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("radio", { name });

test("a fresh rack field switched to Ost-West takes 10° and a pair's spacing, and back takes the usual again", async () => {
  await opened();

  const tilt = page.getByRole("textbox", { name: "Neigung der Module", exact: true });
  const spacing = page.getByRole("textbox", { name: "Reihenabstand", exact: true });

  await expect.element(choice("Reihen", "Einzeln")).toBeChecked();
  await expect.element(choice("Ausrichtung", "Hochkant")).toBeChecked();
  await expect.element(tilt).toHaveValue("15,0");
  await expect.element(spacing).toHaveValue("2,61");

  await userEvent.click(choice("Reihen", "Ost-West"));

  await expect.element(choice("Reihen", "Ost-West")).toBeChecked();
  await expect.element(tilt).toHaveValue("10,0");
  await expect.element(spacing).toHaveValue("3,77");

  await userEvent.click(choice("Reihen", "Einzeln"));

  await expect.element(choice("Reihen", "Einzeln")).toBeChecked();
  await expect.element(tilt).toHaveValue("15,0");
  await expect.element(spacing).toHaveValue("2,61");
});

test("a rack field's left-out place is listed and brought back", async () => {
  await opened();

  const left = page.getByRole("region", { name: "Ausgelassene Plätze" });

  await expect.element(left.getByText("Reihe 1, Platz 2")).toBeVisible();

  await userEvent.click(left.getByRole("button", { name: "Zurückholen" }));

  await expect.element(left).not.toBeInTheDocument();
});
