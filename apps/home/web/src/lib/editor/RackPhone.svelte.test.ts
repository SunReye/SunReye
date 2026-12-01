// A rack field on a phone (#993, ADR 31, ADR 35): the inspector is a sheet over the canvas's lower
// edge, and the Modules level and a rack field's recipe are reached in it as on a desktop. The
// finger's menu and Mehrfach are `rack-touch.test.ts`'s. The page is a phone's: 414 px wide.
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

/** The document `operations` make, as the core stores it. */
function stored(...operations: readonly Operation[]): string {
  const engine = openEngine(wasm);

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A Flachdach with the usual rack field, 13, on it. */
const racked = (): string =>
  stored(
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
  );

async function opened(document: string): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document,
  });
  await settle(() => page.getByRole("complementary").query() !== null);
}

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

const grip = () => page.getByRole("button", { name: "Inspektor aufziehen" });

test("on a phone a rack field's inspector level opens in the pulled-up sheet with its recipe", async () => {
  await opened(racked());
  await userEvent.click(grip());
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Gestellfeld 1" }));

  await expect
    .element(page.getByRole("group", { name: "Reihen" }).getByRole("radio", { name: "Einzeln" }))
    .toBeChecked();
  await expect
    .element(page.getByRole("textbox", { name: "Reihenabstand", exact: true }))
    .toBeVisible();
});

test('on a phone "+" offers a rack field on the ground; one chosen is added and the sheet closes', async () => {
  await opened(stored(TYPED));
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));

  const surroundings = page.getByRole("region", { name: "Zur Umgebung hinzufügen" });

  await userEvent.click(surroundings.getByRole("button", { name: "Gestellfeld" }));
  await expect.element(surroundings).not.toBeInTheDocument();

  await userEvent.click(grip());
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});
