// Balconies in the inspector and on the phone (#947, ADR 35 *Balconies*): the Buildings level's add
// list and the phone's "+" sheet add one in the first free place and pick it; its sizes typed are
// taken, a refused one says why. The controller's own cases are `balconies.test.ts`,
// `balcony-inspector.test.ts` and `balcony-handles.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] }),
};

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high, without openings or balconies. */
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

async function opened(): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: house(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true });

/** Types `value` into the field `name` and leaves it. */
async function typed(name: string, value: string): Promise<void> {
  await userEvent.fill(field(name), value);
  await userEvent.keyboard("{Tab}");
}

const adds = () => page.getByRole("region", { name: "An der Wand hinzufügen" });

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

test("the Buildings level adds a balcony, picked at once, and lists it under its building", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(adds().getByRole("button", { name: "Balkon" }));

  // In its usual size, its floor low enough that its railing stays under the gable's edge (#953).
  await expect.element(page.getByRole("heading", { name: "Balkon 1" })).toBeVisible();
  await expect.element(field("Breite")).toHaveValue("3,00");
  await expect.element(field("Tiefe")).toHaveValue("1,20");
  await expect.element(field("Bodenhöhe")).toHaveValue("2,30");
  await expect.element(field("Geländer")).toHaveValue("1,00");

  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: "Balkon 1" })).toBeVisible();
});

test("a balcony's depth typed is taken, and a floor above the eave is refused with its reason", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(adds().getByRole("button", { name: "Balkon" }));
  await typed("Tiefe", "1,5");

  await expect.element(field("Tiefe")).toHaveValue("1,50");

  await typed("Bodenhöhe", "4");

  await expect
    .element(page.getByRole("alert").getByText("Das ragte über die Oberkante der Wand."))
    .toBeVisible();
  await expect.element(field("Bodenhöhe")).toHaveValue("2,30");
});

test('on a phone "+" offers a balcony; one chosen is added and the sheet closes', async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Balkon" }));

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  await userEvent.click(page.getByRole("button", { name: "Inspektor aufziehen" }));

  await expect.element(field("Geländer")).toHaveValue("1,00");
});
