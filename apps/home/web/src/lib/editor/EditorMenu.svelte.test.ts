// The editor's menu opens on the right button's press; where the browser sends `contextmenu` on its
// release, the event lands on the menu, which keeps the browser's own menu shut (ADR 31).
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorMenu from "../../../../../../packages/builder/src/editor/EditorMenu.svelte";

test("a right click released on the editor's menu opens no browser menu", async () => {
  await render(EditorMenu, {
    menu: { at: [20, 20], items: [{ action: "delete" }] },
    onact: () => {},
  });

  const menu = page.getByRole("menu").element();
  const released = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });

  expect(menu.dispatchEvent(released)).toBe(false);
});

test("a wall's menu words an equipment object, each device of its second menu by name, and why none is left", async () => {
  await render(EditorMenu, {
    menu: {
      at: [20, 20],
      items: [
        { action: "add.equipment", why: "no_device" },
        { action: "add.battery.7", name: "Deye SUN-10K · Batteriespeicher" },
      ],
    },
    onact: () => {},
  });

  const items = page.getByRole("menu");

  await expect.element(items.getByText("Gerät hinzufügen")).toBeVisible();
  await expect
    .element(items.getByRole("menuitem", { name: "Deye SUN-10K · Batteriespeicher" }))
    .toBeVisible();
  await expect.element(items.getByText("Kein Gerät ohne Platz.")).toBeVisible();
});
