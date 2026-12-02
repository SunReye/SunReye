// The editor's context menu on touch (ADR 31 *The menu*, #1016): its rows are 42 px high. The
// file emulates touch, so it runs in a tab of its own.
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
