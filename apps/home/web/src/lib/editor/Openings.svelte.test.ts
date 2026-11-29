// Openings in the inspector and on the phone (#945, ADR 35 *Openings*): the Buildings level's add
// list and the phone's "+" sheet add one in the first free place and pick it; its width, height
// and sill typed are taken, a refused one says why. The controller's own cases are
// `openings.test.ts`, `opening-inspector.test.ts` and `opening-handles.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-29T00:00:00Z", warnings: [] }),
};

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high, without openings. */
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
  await settle(() => page.getByRole("complementary").query() !== null);
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true });

/** Types `value` into the field `name` and leaves it. */
async function typed(name: string, value: string): Promise<void> {
  await userEvent.fill(field(name), value);
  await userEvent.keyboard("{Tab}");
}

const adds = () => page.getByRole("region", { name: "An der Wand hinzufügen" });

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

test("the Buildings level adds an opening, picked at once, and lists it under its building", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(adds().getByRole("button", { name: "Garagentor" })).toBeVisible();
  await userEvent.click(adds().getByRole("button", { name: "Haustür" }));

  // In its usual size, on the ground.
  await expect.element(page.getByRole("heading", { name: "Haustür 1" })).toBeVisible();
  await expect.element(field("Breite")).toHaveValue("1,00");
  await expect.element(field("Höhe")).toHaveValue("2,10");
  await expect.element(field("Brüstung")).toHaveValue("0,00");

  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: "Haustür 1" })).toBeVisible();
});

test("an opening's width typed is taken, and a door's sill is refused with its reason", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(adds().getByRole("button", { name: "Haustür" }));
  await typed("Breite", "1,2");

  await expect.element(field("Breite")).toHaveValue("1,20");

  await typed("Brüstung", "1");

  await expect
    .element(page.getByRole("alert").getByText("Eine Tür steht auf dem Boden."))
    .toBeVisible();
  await expect.element(field("Brüstung")).toHaveValue("0,00");
});

test('on a phone "+" offers the openings; one chosen is added and the sheet closes', async () => {
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Hinzufügen", exact: true }));
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Fenster" }));

  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  // The new window is picked: pulled up, the inspector shows its sizes.
  await userEvent.click(page.getByRole("button", { name: "Inspektor aufziehen" }));

  await expect.element(field("Brüstung")).toHaveValue("0,90");
});

test("Ctrl+C and Ctrl+V stay a text field's while it has the focus, and off it add a copy (#946)", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(adds().getByRole("button", { name: "Haustür" }));
  await userEvent.click(field("Breite"));
  await userEvent.keyboard("{Control>}c{/Control}{Control>}v{/Control}");

  await expect.element(page.getByRole("heading", { name: "Haustür 1" })).toBeVisible();

  // Off the field, the same keys copy the door and add one beside it, picked.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

  await userEvent.keyboard("{Control>}c{/Control}{Control>}v{/Control}");

  await expect.element(page.getByRole("heading", { name: "Haustür 2" })).toBeVisible();
});

test("a glass opening's night light is chosen from Automatisch, Leuchtet and Dunkel; a garage door offers none (#946)", async () => {
  await page.viewport(1280, 800);
  await opened();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await userEvent.click(adds().getByRole("button", { name: "Haustür" }));

  const light = page.getByRole("group", { name: "Nachtlicht" });

  await expect.element(light.getByRole("radio", { name: "Automatisch" })).toBeChecked();
  await userEvent.click(light.getByRole("radio", { name: "Leuchtet" }));

  await expect.element(light.getByRole("radio", { name: "Leuchtet" })).toBeChecked();

  // Back on the Buildings level once the door's page has slid away.
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  await expect.element(page.getByRole("heading", { name: "Haustür 1" })).not.toBeInTheDocument();
  await userEvent.click(adds().getByRole("button", { name: "Garagentor" }));

  await expect.element(page.getByRole("heading", { name: "Garagentor 1" })).toBeVisible();
  await expect.element(light).not.toBeInTheDocument();
});
