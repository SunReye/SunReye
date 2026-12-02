// The editor's views on the page (#927): the 3D/2D switch beside the views' button, its menu
// closed until asked for, and the Plan and the 3D camera side by side without the switch. The
// cameras' own cases are `cameras.test.ts` and `views.test.ts`; nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { settle } from "../motion/clock.harness.ts";
import { onDesktop } from "./canvas.harness.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] }),
};

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

const refusal = (code: string): string => code;

afterEach(() => {
  // The views are kept per browser: each test opens on its own.
  localStorage.clear();
});

test("the views' button offers the presets in 3D and Norden oben once the switch shows 2D", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  const views = page.getByRole("button", { name: "Ansichten" });

  // Closed until asked for.
  await expect.element(page.getByRole("menuitem", { name: "Isometrisch" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("radio", { name: "3D" })).toBeChecked();

  await userEvent.click(views);

  await expect.element(page.getByRole("menuitem", { name: "Norden" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Isometrisch" })).toBeVisible();

  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("radio", { name: "2D" }));

  await expect.element(page.getByRole("radio", { name: "2D" })).toBeChecked();

  await userEvent.click(views);

  await expect.element(page.getByRole("menuitem", { name: "Norden oben" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Isometrisch" })).not.toBeInTheDocument();
  // The camera shown is kept for the next visit.
  expect(localStorage.getItem("sunreye.editor.views.one")).toContain('"look":"plan"');
});

test("the views' menu is a canvas chip: it does not blur the canvas", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await userEvent.click(page.getByRole("button", { name: "Ansichten" }));
  await expect.element(page.getByRole("menuitem", { name: "Norden" })).toBeVisible();

  const menu = document.querySelector('[data-slot="dropdown-menu-content"]');

  if (menu === null) throw new Error("the overlay is not open");

  expect(getComputedStyle(menu).backdropFilter).toBe("none");
});

test("Space on a focused button presses it: it holds no pan", async () => {
  let saves = 0;

  const counting: Store = {
    save: () => {
      saves += 1;

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };

  await render(Editor, { wasm, store: counting, filters: FILTERS, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  page.getByRole("button", { name: "Speichern" }).element().focus();
  await userEvent.keyboard(" ");

  await expect.poll(() => saves).toBe(1);
});

test("Enter on a focused button presses it, where Roof from lines would take Enter", async () => {
  let saves = 0;

  const counting: Store = {
    save: () => {
      saves += 1;

      return Promise.resolve({ appliesFrom: "2026-11-27T00:00:00Z", warnings: [] });
    },
  };

  const drawing = [
    { name: "dach", pickable: ["part"], modes: ["select", "roofFromLines"] },
  ] as const;

  await render(Editor, { wasm, store: counting, filters: drawing, refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);

  page.getByRole("button", { name: "Speichern" }).element().focus();
  await userEvent.keyboard("{Enter}");

  await expect.poll(() => saves).toBe(1);
});

test("side by side, the Plan and the 3D camera are two canvases and the switch is gone", async () => {
  await render(Editor, { wasm, store, filters: FILTERS, refusal, cameras: "both" });
  await settle(() => page.getByRole("toolbar").query() !== null);

  expect(page.getByLabelText("Gebäude-Editor").all()).toHaveLength(2);
  expect(page.getByRole("button", { name: "Ansichten" }).all()).toHaveLength(2);
  await expect.element(page.getByRole("radio", { name: "2D" })).not.toBeInTheDocument();
});
