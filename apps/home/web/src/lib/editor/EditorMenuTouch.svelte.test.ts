// The editor's context menu on touch (ADR 31 *The menu*, #1016, #1017): its rows are 42 px high and
// a submenu replaces them under "Zurück". The file emulates touch, so it runs in a tab of its own.
import "../../app.css";
import { expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import Harness from "./menu.harness.svelte";

test("a row is 42 px high on touch", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });

  try {
    await render(Harness, {
      menu: { at: [20, 20], items: [{ action: "move" }, { action: "rotate" }] },
    });
    await expect.element(page.getByRole("menu", { name: "Kontextmenü" })).toBeVisible();

    const element = page.getByRole("menuitem", { name: /^Drehen/u }).element();

    expect(element instanceof HTMLElement ? element.offsetHeight : Number.NaN).toBe(42);
  } finally {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
});

test("a submenu replaces the menu's rows under Zurück, and Zurück brings them back", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });

  try {
    await render(Harness, {
      menu: {
        at: [20, 20],
        items: [{ action: "move" }, { action: "add.window" }, { action: "add.balcony" }],
      },
      title: { name: "Haus" },
    });

    await page.getByRole("menuitem", { name: /^An der Wand hinzufügen/u }).click();

    await expect.element(page.getByRole("menuitem", { name: "Zurück" })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Fenster" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: /^Verschieben/u }))
      .not.toBeInTheDocument();

    await page.getByRole("menuitem", { name: "Zurück" }).click();

    await expect.element(page.getByRole("menuitem", { name: /^Verschieben/u })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Fenster" })).not.toBeInTheDocument();
  } finally {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
});
