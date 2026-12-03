// The inspector beside the canvas (#928): an empty scene's templates, the draft offered back, a
// building's openings, a sloped face's ready dormers, the selection's numbers and the foot's Save.
// The controller's own cases are `inspector.test.ts`, `templates.test.ts`, `drafts.test.ts`,
// `ready.test.ts` and `ready-menu.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { addOnHouse, chooseLevel, keepOpening, onDesktop, plusAdd } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const refusal = (code: string): string => code;

/** Where the editor mirrors its draft (`Editor.svelte`). */
const DRAFT = "sunreye.editor.draft";

/** A store that keeps every Save at once. */
function keeping(): Store & { readonly kept: string[] } {
  const kept: string[] = [];

  return {
    kept,
    save: ({ document }) => {
      kept.push(document);

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };
}

/** The editor as Home opens it, on `document` where one is stored. */
async function opened(store: Store, document?: string): Promise<void> {
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal,
    ...(document !== undefined && { document }),
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

/** What the open tooltip says. */
const tipped = (): string =>
  document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? "";

afterEach(() => {
  localStorage.clear();
});

test("an empty scene offers the templates; one placed shows the dot and Save keeps it", async () => {
  const store = keeping();

  await opened(store);
  await userEvent.click(page.getByRole("button", { name: "Einfamilienhaus mit Satteldach" }));

  await expect
    .element(page.getByRole("region", { name: "Womit beginnen?" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
  // Selected: the inspector shows its building.
  await expect.element(page.getByRole("heading", { name: "Haus" })).toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Speichern", exact: true }));

  expect(store.kept).toHaveLength(1);
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .not.toBeInTheDocument();
});

test("a draft left in the browser is offered back, and Restore loads it, keyed where it had no key", async () => {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "bungalow", corner: [-6, -5] });

  const draft = engine.save();

  if (draft instanceof Object) throw new TypeError(draft.refused.code);

  localStorage.setItem(DRAFT, draft);

  const store = keeping();

  await opened(store);
  await userEvent.click(page.getByRole("button", { name: "Wiederherstellen" }));
  await userEvent.click(page.getByRole("button", { name: "Speichern", exact: true }));

  // A draft mirrored before documents had keys gets one (ADR 34); it is otherwise as left.
  const [kept] = store.kept;

  expect(kept).toMatch(/^\{"version":1,"nextId":\d+,"key":"[^"]+",/u);
  expect(kept?.replace(/"key":"[^"]+",/u, "")).toBe(draft);
  // Kept: the draft is dropped.
  expect(localStorage.getItem(DRAFT)).toBeNull();
});

/** A detached house standing, as the core stores it. */
function houseDocument(): string {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const stored = engine.save();

  if (stored instanceof Object) throw new TypeError(stored.refused.code);

  return stored;
}

test("a building's page adds a window", async () => {
  const store = keeping();

  await opened(store, houseDocument());
  await addOnHouse("Fenster");

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test("the level switcher names the levels in working order with Ertrag set apart, and opens on Gebäude", async () => {
  await opened(keeping());

  const levels = page.getByRole("group", { name: "Ebenen" });

  await expect.element(levels.getByRole("radio", { name: "Gebäude" })).toBeChecked();
  expect(levels.element().textContent?.replaceAll(/\s+/gu, "")).toBe(
    "GebäudeUmgebungModuleStringsGeräteErtrag",
  );

  await userEvent.click(levels.getByRole("radio", { name: "Module" }));

  await expect.element(levels.getByRole("radio", { name: "Module" })).toBeChecked();
  // The inspector has no root list: the level's list is its first page.
  await expect.element(page.getByRole("button", { name: "Inspektor" })).not.toBeInTheDocument();
});

test("Save is filled while a step is unsaved and reads Gespeichert after; its popover holds the day", async () => {
  const store = keeping();

  await opened(store, houseDocument());
  await addOnHouse("Fenster");

  const save = page.getByRole("button", { name: "Speichern", exact: true });

  await expect.element(save).toBeEnabled();
  await userEvent.click(save);

  expect(store.kept).toHaveLength(1);
  await expect.element(page.getByRole("button", { name: "Gespeichert" })).toBeDisabled();

  await userEvent.click(page.getByRole("button", { name: "Speichern: Optionen" }));

  await expect.element(page.getByText("Gespeichert, gilt ab", { exact: false })).toBeVisible();
});

test("the rail's tooltip names a mode with its key", async () => {
  await opened(keeping());
  page.getByRole("radio", { name: "Verschieben" }).element().focus();

  await expect.poll(tipped).toContain("Verschieben");
  expect(tipped()).toContain("M");
});

test("a sloped roof face picked in Modules offers the ready dormers; one chosen is placed", async () => {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const house = engine.save();

  if (house instanceof Object) throw new TypeError(house.refused.code);

  keepOpening();
  await opened(keeping(), house);
  await chooseLevel("Module");

  // On the south roof face, 1 m in from its eave at x = 1, seen from the opening camera.
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onSouth = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onSouth) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);
  await plusAdd("Satteldachgaube");

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
});

test("the selection's numbers show the language's decimal comma, and a typed comma is taken", async () => {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const house = engine.save();

  if (house instanceof Object) throw new TypeError(house.refused.code);

  keepOpening();
  await opened(keeping(), house);
  await chooseLevel("Module");

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onSouth = [1, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onSouth) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);

  const pitch = page.getByRole("textbox", { name: "Neigung" });

  await expect.element(pitch).toHaveValue("35,0");
  await expect.element(page.getByText("58,2 m²").first()).toBeVisible();

  await userEvent.fill(pitch, "40,5");
  await userEvent.keyboard("{Tab}");

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();
  await expect.element(pitch).toHaveValue("40,5");
});

test("a stored house away from the origin opens in the middle of the canvas between its zones", async () => {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [40, 30] });

  const house = engine.save();

  if (house instanceof Object) throw new TypeError(house.refused.code);

  await opened(keeping(), house);

  // The bars take 64 px along the top and the rail 64 px down the left (ADR 35 *Zones*).
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const middle = [64 + (canvas.width - 64) / 2, 64 + (canvas.height - 64) / 2] as const;

  await press("mouse", [[canvas.left + middle[0], canvas.top + middle[1]]]);

  await expect.element(page.getByRole("region", { name: "Baukörper" })).toBeVisible();
});

test("an empty scene's Buildings list is the templates; declined, it says what goes there and offers to draw", async () => {
  await opened(keeping());
  await userEvent.click(page.getByRole("button", { name: "Leer beginnen" }));

  await expect.element(page.getByText("Hier stehen die Gebäude.")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Haus zeichnen" }));

  await expect.element(page.getByRole("radio", { name: "Gebäude zeichnen" })).toBeChecked();
});

test("the templates stay the Buildings list's: another level's empty list names its own and offers its add", async () => {
  await opened(keeping());
  await chooseLevel("Umgebung");

  await expect
    .element(page.getByRole("region", { name: "Womit beginnen?" }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("Hier liegen Boden, Zäune, Bäume und Stellplätze."))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Bodenfläche anlegen" })).toBeVisible();

  await chooseLevel("Module");
  await expect.element(page.getByText("Hier stehen die Modulfelder.")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Reihe legen" }));
  await expect.element(page.getByRole("radio", { name: "Reihe legen" })).toBeChecked();

  await chooseLevel("Strings");
  await expect.element(page.getByText("Hier stehen die Strings.")).toBeVisible();
  await expect.element(page.getByText("Hier ist noch nichts.")).not.toBeInTheDocument();
});
