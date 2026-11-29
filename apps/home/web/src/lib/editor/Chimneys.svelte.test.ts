// Roof chimneys and windows in the inspector and on the phone (#948, #949, ADR 35 *Roof chimneys*,
// *Roof windows*): with a roof face selected at the Modules level, the add list and the phone's "+"
// sheet add one nearest the face's middle and pick it; its sizes typed are taken. The controller's
// own cases are `chimneys.test.ts`, `chimney-inspector.test.ts`, `chimney-handles.test.ts` and
// `roof-windows.test.ts`.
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

const ADDS = { name: "Auf die Dachfläche" };

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

/** The Modules level drilled to and its first roof face picked from the list. */
async function faced(): Promise<void> {
  await userEvent.click(page.getByRole("button", { name: "Module", exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));
}

test("a selected roof face adds a chimney, picked at once, and its depth typed is taken", async () => {
  await page.viewport(1280, 800);
  await opened();
  await faced();
  await userEvent.click(
    page.getByRole("region", ADDS).getByRole("button", { name: "Schornstein" }),
  );

  await expect.element(page.getByRole("heading", { name: "Schornstein 1" })).toBeVisible();
  await expect.element(field("Breite")).toHaveValue("0,60");
  await expect.element(field("Tiefe")).toHaveValue("0,60");
  await expect.element(field("Höhe")).toHaveValue("1,00");

  await typed("Tiefe", "0,8");

  await expect.element(field("Tiefe")).toHaveValue("0,80");
});

test('on a phone "+" offers a chimney while a roof face is selected; one chosen is added', async () => {
  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });

  await opened();
  await userEvent.click(grip);
  await faced();
  // Pulled up, the sheet takes the canvas's "+" away; let down, the face stays selected.
  await userEvent.click(grip);
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await userEvent.click(
    page.getByRole("dialog").getByRole("region", ADDS).getByRole("button", { name: "Schornstein" }),
  );

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("heading", { name: "Schornstein 1" })).toBeInTheDocument();
});

test("a selected roof face adds a roof window, picked at once, and its length typed is taken", async () => {
  await page.viewport(1280, 800);
  await opened();
  await faced();
  await userEvent.click(
    page.getByRole("region", ADDS).getByRole("button", { name: "Dachflächenfenster" }),
  );

  await expect.element(page.getByRole("heading", { name: "Dachflächenfenster 1" })).toBeVisible();
  await expect.element(field("Breite")).toHaveValue("0,78");
  await expect.element(field("Länge")).toHaveValue("1,18");

  await typed("Länge", "1,5");

  await expect.element(field("Länge")).toHaveValue("1,50");
});

test('on a phone "+" offers a roof window while a roof face is selected; one chosen is added', async () => {
  const grip = page.getByRole("button", { name: "Inspektor aufziehen" });

  await opened();
  await userEvent.click(grip);
  await faced();
  await userEvent.click(grip);
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await userEvent.click(
    page
      .getByRole("dialog")
      .getByRole("region", ADDS)
      .getByRole("button", { name: "Dachflächenfenster" }),
  );

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("heading", { name: "Dachflächenfenster 1" }))
    .toBeInTheDocument();
});
