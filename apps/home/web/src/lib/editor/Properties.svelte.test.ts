// Properties in the inspector (#944): a building's name typed shows in the Buildings list, a part's
// roof colour comes from a swatch and its open mark from a tick, a roof face's covering from a
// select field. The controller's own cases are `properties.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

/** Every Save kept, the last last. */
const kept: string[] = [];

const store: Store = {
  save: ({ document }) => {
    kept.push(document);

    return Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] });
  },
};

/** A gabled house round the origin: building 1, part 2, roof faces 11 and 12. */
function house(): string {
  const engine = openEngine(wasm);

  engine.apply({
    op: "placeRoof",
    roof: "satteldach",
    corner: [-5, -4],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 6,
  });

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

async function opened(): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document: house(),
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

/** What the last Save kept. */
const lastSaved = async (): Promise<string> => {
  await userEvent.click(page.getByRole("button", { name: "Speichern", exact: true }));

  return kept.at(-1) ?? "";
};

afterEach(() => {
  localStorage.clear();
});

test("a building's name typed is listed in its place, and saved", async () => {
  await opened();
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }));
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "Garage");
  await userEvent.keyboard("{Tab}");
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: /^Garage/u })).toBeVisible();
  expect(await lastSaved()).toContain('"name":"Garage"');
});

test("a building without a name shows the name the list shows in its field, and emptying the field returns to it", async () => {
  await opened();
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }));

  const field = page.getByRole("textbox", { name: "Name", exact: true });

  await expect.element(field).toHaveAttribute("placeholder", "Haus");

  await userEvent.fill(field, "Garage");
  await userEvent.keyboard("{Tab}");
  await userEvent.clear(field);
  await userEvent.keyboard("{Tab}");

  await expect.element(field).toHaveValue("");
  await expect.element(field).toHaveAttribute("placeholder", "Haus");
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await expect.element(page.getByRole("button", { name: /^Haus\b/u })).toBeVisible();
});

test("a part's roof colour from a swatch and its open mark from a tick are saved", async () => {
  await opened();
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }));
  await userEvent.click(page.getByRole("radio", { name: "Anthrazit" }));
  await userEvent.click(page.getByRole("checkbox"));

  await expect.element(page.getByRole("radio", { name: "Anthrazit" })).toBeChecked();

  const saved = await lastSaved();

  expect(saved).toContain('"roofColour":"#383e42"');
  expect(saved).toContain('"open":true');
});

test("a roof face's covering selected in the desktop value dialog is saved", async () => {
  await opened();
  await chooseLevel("Module");
  await userEvent.click(page.getByRole("button", { name: "Dachfläche 1" }));

  const covering = page.getByRole("button", { name: "Bedeckung" });

  await covering.click();
  const dialog = page.getByRole("dialog", { name: "Bedeckung" });
  const wheel = dialog.getByRole("spinbutton", { name: "Bedeckung" });

  await expect.element(dialog).toHaveAttribute("data-slot", "dialog-content");
  await wheel.click();
  await userEvent.keyboard("{ArrowUp}{ArrowUp}");
  await expect.element(wheel).toHaveAttribute("aria-valuetext", "Schiefer");
  await dialog.getByRole("button", { name: /^Übernehmen/u }).click();

  await expect.element(covering).toHaveTextContent("Schiefer");
  expect(await lastSaved()).toContain('"covering":"slate"');
});

test("a custom roof colour is typed as #rrggbb, and another format is refused and said why", async () => {
  await opened();
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }));

  const own = page.getByRole("textbox", { name: "Dachfarbe: Eigene Farbe" });

  await userEvent.fill(own, "rot");
  await userEvent.keyboard("{Tab}");

  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Nur eine Farbe als #rrggbb geht.");

  await userEvent.fill(own, "#7a2e1d");
  await userEvent.keyboard("{Tab}");

  await expect.element(own).toHaveValue("#7a2e1d");
  expect(await lastSaved()).toContain('"roofColour":"#7a2e1d"');
});
