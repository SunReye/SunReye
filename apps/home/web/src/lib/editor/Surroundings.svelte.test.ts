// The Surroundings level carries what the host puts on it (ADR 33): in Home, the site action. The
// other levels do not.
import "../../app.css";
import { createRawSnippet } from "svelte";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-28T00:00:00Z", warnings: [] }),
};

const hosted = createRawSnippet(() => ({
  render: () => "<button>Host action</button>",
}));

async function opened(): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    surroundings: hosted,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

test("the host's action shows on the Surroundings level", async () => {
  await opened();

  await userEvent.click(page.getByRole("button", { name: "Umgebung", exact: true }));

  await expect.element(page.getByRole("button", { name: "Host action" })).toBeVisible();
});

test("the Buildings level has none of the host's action", async () => {
  await opened();

  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect
    .element(page.getByRole("button", { name: "Gebäude 1" }).or(page.getByRole("heading").first()))
    .toBeVisible();
  expect(page.getByRole("button", { name: "Host action" }).query()).toBeNull();
});
