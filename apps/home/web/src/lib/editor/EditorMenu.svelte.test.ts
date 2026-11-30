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
