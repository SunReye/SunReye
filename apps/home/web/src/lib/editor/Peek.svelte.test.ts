// The inspector's peek (ADR 35 *Three conditions*, #1029): a sheet over a phone's or any portrait
// screen's lower edge shows the selection's name, facts and "⋯", or the level and "＋", and Save
// only while a step is unsaved; selecting does not pull it up, a tap on its header does. The page
// is a phone's: 414 px wide.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { addOnHouse, keepOpening } from "./canvas.harness.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const keeping: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
};

/** A house standing, as the core stores it. */
function house(): string {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const stored = engine.save();

  if (stored instanceof Object) throw new TypeError(stored.refused.code);

  return stored;
}

async function opened(): Promise<void> {
  await render(Editor, {
    wasm,
    store: keeping,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: house(),
  });
  await settle(() => page.getByRole("complementary").query() !== null);
}

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

const grip = () => page.getByRole("button", { name: "Inspektor aufziehen" });

/** A click on the house's south roof, which selects it at the Buildings level. */
async function selectHouse(): Promise<void> {
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onSouth = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onSouth) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);
}

test("selecting on the canvas does not pull the sheet up; its peek names the selection and its ⋯ works", async () => {
  keepOpening();
  await opened();
  await selectHouse();

  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByRole("heading", { name: "Haus" })).toBeVisible();

  // The head is not inert while peeking: its ⋯ opens the object's menu.
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));

  await expect.element(page.getByRole("menuitem", { name: /^Löschen/u })).toBeVisible();
  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
});

test("a tap on the peek's header pulls the sheet up", async () => {
  keepOpening();
  await opened();
  await selectHouse();
  // The title is a handle for a pointer: a button laid over it, which only a pointer finds.
  const handle = page.getByRole("heading", { name: "Haus" }).element().parentElement;

  await userEvent.click(page.elementLocator(handle!.querySelector("button")!));

  await expect.element(grip()).toHaveAttribute("aria-expanded", "true");
});

test("Save stands in the peek only while a step is unsaved, its options always, and is one", async () => {
  await opened();

  const save = page.getByRole("button", { name: "Speichern", exact: true });
  const options = page.getByRole("button", { name: "Speichern: Optionen" });

  await expect.element(save).not.toBeInTheDocument();
  await expect.element(options).toBeVisible();

  await userEvent.click(grip());
  await addOnHouse("Fenster");
  await userEvent.click(grip());

  await expect.element(save).toBeVisible();
  // In the peek, not at the canvas's top right: that is the compass's and the view button's.
  await expect
    .poll(() => save.element().getBoundingClientRect().top)
    .toBeGreaterThan(window.innerHeight / 2);
  expect(page.getByRole("button", { name: "Speichern", exact: true }).elements()).toHaveLength(1);

  await userEvent.click(save);

  await expect.element(save).not.toBeInTheDocument();
  await expect.element(options).toBeVisible();
});

test("on a portrait tablet with a mouse Save is in the peek, undo and redo stay at the top right", async () => {
  await page.viewport(768, 1024);
  await opened();
  await userEvent.click(grip());
  await addOnHouse("Fenster");
  await userEvent.click(grip());

  const save = page.getByRole("button", { name: "Speichern", exact: true });
  await expect
    .poll(() => save.element().getBoundingClientRect().top)
    .toBeGreaterThan(window.innerHeight / 2);
  await expect.element(page.getByRole("button", { name: "Rückgängig" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Wiederholen" })).toBeVisible();
});

test("a portrait screen with a mouse has the sheet, and its menu has a mouse's small rows", async () => {
  await page.viewport(768, 1024);
  keepOpening();
  await opened();
  await selectHouse();
  await expect.element(grip()).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));

  // Not touch's 42 px: rows and submenus follow the pointer, not the sheet (EditorMenuList).
  await expect.element(page.getByRole("menuitem", { name: /^Löschen/u })).toBeVisible();
  expect(page.getByRole("menuitem").first().element().getBoundingClientRect().height).toBeLessThan(
    40,
  );
});
