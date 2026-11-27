// The inspector beside the canvas (#928): an empty scene's templates, the draft offered back, a
// level's ready roofs, the selection's numbers and the foot's Save. The controller's own cases are
// `inspector.test.ts`, `templates.test.ts`, `drafts.test.ts` and `ready.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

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
  await expect.element(page.getByRole("heading", { name: "Gebäude" })).toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  expect(store.kept).toHaveLength(1);
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .not.toBeInTheDocument();
});

test("a draft left in the browser is offered back, and Restore loads it", async () => {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "bungalow", corner: [-6, -5] });

  const draft = engine.save();

  if (draft instanceof Object) throw new TypeError(draft.refused.code);

  localStorage.setItem(DRAFT, draft);

  const store = keeping();

  await opened(store);
  await userEvent.click(page.getByRole("button", { name: "Wiederherstellen" }));
  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  expect(store.kept).toEqual([draft]);
  // Kept: the draft is dropped.
  expect(localStorage.getItem(DRAFT)).toBeNull();
});

test("the Buildings level adds a ready roof; Back goes out to the root", async () => {
  const store = keeping();

  await opened(store);
  await userEvent.click(page.getByRole("button", { name: "Leer beginnen" }));
  await userEvent.click(page.getByRole("button", { name: "Gebäude" }));
  await userEvent.click(page.getByRole("button", { name: "Walmdach" }));

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Zurück" }));
  await userEvent.click(page.getByRole("button", { name: "Zurück" }));

  await expect.element(page.getByRole("button", { name: "Module" })).toBeVisible();
});
