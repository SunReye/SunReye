// The editor's context menu opened over the canvas by a right click (ADR 31 *The menu*, #1016): it
// opens beside the pointer, Esc and a click on the canvas take it back, and a choice there is taken.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- reads the DOM events and elements in place. */
import "../../app.css";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, type Store } from "@sunreye/builder/editor";
import { ValueEditor } from "@sunreye/builder/controls";
import { editable } from "@sunreye/builder/values";
import { settle } from "../motion/clock.harness.ts";
import { keeping, onCanvas, onDesktop, played, stored, wasm, watched } from "./canvas.harness.ts";

onDesktop();

const refusal = (code: string): string => code;

const FILTERS = [{ name: "dach", pickable: ["part"], modes: ["select", "rectangle"] }] as const;

afterEach(() => {
  vi.restoreAllMocks();
  // The views are kept per browser (#927): each test opens on the opening camera.
  localStorage.clear();
});

/** Captures the browser's event before the editor has a chance to cancel it. */
function contextEvents(): () => boolean[] {
  const events: MouseEvent[] = [];
  const stop = new AbortController();

  document.addEventListener(
    "contextmenu",
    (event: MouseEvent) => {
      events.push(event);
    },
    { capture: true, signal: stop.signal },
  );
  onTestFinished(() => {
    stop.abort();
  });

  return () => events.map((event) => event.defaultPrevented);
}

async function rightClick(x: number, y: number): Promise<void> {
  const right = { button: "right", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...right, type: "mouseReleased" });
}

/** A right click on the house, in the middle of the opening view: its menu opens beside it. */
async function opened(store: Store, at: readonly [number, number] = [0.5, 0.5]) {
  await render(Editor, { wasm, store, filters: FILTERS, document: stored(), refusal });
  await settle(() => page.getByRole("toolbar").query() !== null);
  played();

  const [x, y] = onCanvas(at[0], at[1]);
  await rightClick(x, y);

  const menu = page.getByRole("menu", { name: "Kontextmenü" });

  await expect.element(menu).toBeVisible();

  return { menu, x };
}

test("Esc takes back the open menu", async () => {
  const { menu } = await opened(keeping());

  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
});

test("Esc takes back the menu with a submenu open", async () => {
  // Empty ground: the drawing tools are a submenu.
  const { menu } = await opened(keeping(), [0.15, 0.15]);

  await page.getByRole("menuitem", { name: /^Zeichnen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: /^Gebäude zeichnen/u })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(menu).not.toBeInTheDocument();
});

test("a click on the canvas closes the menu with a submenu open", async () => {
  const { menu } = await opened(keeping(), [0.15, 0.15]);

  await page.getByRole("menuitem", { name: /^Zeichnen/u }).click();
  await expect.element(page.getByRole("menuitem", { name: /^Gebäude zeichnen/u })).toBeVisible();

  const [x, y] = onCanvas(0.9, 0.9);
  const left = { button: "left", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mouseReleased" });
  await expect.element(menu).not.toBeInTheDocument();
});

test("a click on the canvas away from the menu closes it", async () => {
  const { menu } = await opened(keeping());
  const [x, y] = onCanvas(0.9, 0.9);
  const left = { button: "left", x, y, clickCount: 1 } as const;

  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mousePressed" });
  await cdp().send("Input.dispatchMouseEvent", { ...left, type: "mouseReleased" });
  await expect.element(menu).not.toBeInTheDocument();
});

test("a right click on the house opens the menu beside it, and Delete there removes it", async () => {
  const drawn = watched();
  const store = keeping();
  const events = contextEvents();
  const { menu, x } = await opened(store);

  expect(events()).toEqual([true]);

  // The kit's spring-in settles first.
  await expect.poll(() => menu.element().getBoundingClientRect().left).toBeCloseTo(x, 0);

  await userEvent.click(menu.getByRole("menuitem", { name: /^Löschen/u }));
  played();

  await expect.element(menu).not.toBeInTheDocument();
  await expect.element(page.getByRole("status")).toBeVisible();
  drawn();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  expect(store.kept).toEqual(['{"version":1,"nextId":12,"scene":{"buildings":[]}}']);
});

test("right-clicking an editor control does not open the browser menu", async () => {
  await render(Editor, { wasm, store: keeping(), filters: FILTERS, document: stored(), refusal });
  const weather = page.getByRole("button", { name: "Wetter", exact: true });

  await expect.element(weather).toBeVisible();

  const events = contextEvents();

  await rightClickOn(weather.element());

  expect(events()).toEqual([true]);
  await expect.element(page.getByRole("menu", { name: "Kontextmenü" })).not.toBeInTheDocument();
});

async function rightClickOn(element: Element): Promise<void> {
  const { left, top, width, height } = element.getBoundingClientRect();

  await rightClick(left + width / 2, top + height / 2);
}

test("right-clicking a desktop picker cancels the browser menu except in its text field", async () => {
  const edit = editable({ key: "charge", name: "Ladestrom", range: { min: 0, max: 100 }, step: 1 });

  await render(ValueEditor, {
    key: "charge",
    edit,
    open: true,
    current: 50,
    onapply: () => Promise.resolve({ kind: "confirmed" }),
  });

  const dialog = page.getByRole("dialog", { name: "Ladestrom" });

  await expect.element(dialog).toHaveAttribute("data-slot", "dialog-content");

  const events = contextEvents();

  await rightClickOn(dialog.getByRole("spinbutton").element());
  await dialog.getByRole("button", { name: "Ladestrom eingeben" }).click();
  await rightClickOn(dialog.getByRole("textbox").element());

  expect(events()).toEqual([true, false]);
});
