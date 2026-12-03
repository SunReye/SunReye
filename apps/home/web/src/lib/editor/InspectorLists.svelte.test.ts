// The inspector's lists and typed numbers (#941): a level lists its objects, a row selects in the
// canvas and a click in the canvas drills to the object; a length, a position, a turn and an eave
// height typed are taken, a refused one says why. The controller's own cases are
// `inspector-lists.test.ts` and `inspector-numbers.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { OPENING, pixelOf } from "../../../../../../packages/builder/src/editor/camera.ts";
import { press } from "./pointer.harness.ts";
import { settle } from "../motion/clock.harness.ts";
import { chooseLevel, keepOpening, onDesktop } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const wasm = await fetchWasm();

onDesktop();

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-11-28T00:00:00Z", warnings: [] }),
};

/** The document of an empty scene once `operations` ran. */
function documentOf(...operations: readonly Operation[]): string {
  const engine = openEngine(wasm);

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** A gabled house round the origin, 10 m by 8 m, its eaves 3 m high. */
const HOUSE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

async function opened(document: string): Promise<void> {
  keepOpening();
  await render(Editor, {
    wasm,
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    document,
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
}

const field = (name: string) => page.getByRole("textbox", { name, exact: true });

/** Types `value` into the field `name` and leaves it. */
async function typed(name: string, value: string): Promise<void> {
  await userEvent.fill(field(name), value);
  await userEvent.keyboard("{Tab}");
}

afterEach(() => {
  localStorage.clear();
});

test("the Buildings level lists the house with its size, and a row picked drills to its page", async () => {
  await opened(documentOf(HOUSE));
  await chooseLevel("Gebäude");

  await expect.element(page.getByRole("button", { name: /^Haus 10,00 × 8,00 m/u })).toBeVisible();
  // What stands on it is listed by kind, with counts.
  await expect.element(page.getByRole("button", { name: /^Dachflächen 2/u })).toBeVisible();

  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());

  await expect.element(page.getByRole("heading", { name: "Haus" })).toBeVisible();
  await expect.element(field("Länge")).toHaveValue("10,00");
  await expect.element(field("Breite")).toHaveValue("8,00");
  await expect.element(field("Dachneigung")).not.toBeInTheDocument();
  await expect.element(page.getByText("Dachneigung")).toBeVisible();

  // Back to the level, named on its button.
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  await expect.element(page.getByRole("button", { name: /^Haus\b/u }).first()).toBeVisible();
});

test("a click on the house in the canvas drills the level to its part", async () => {
  await opened(documentOf(HOUSE));
  await chooseLevel("Gebäude");

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onRoof = [-3, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onRoof) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);

  await expect.element(page.getByRole("heading", { name: "Haus" })).toBeVisible();
});

test("a length, a position, a turn and an eave height typed are each taken", async () => {
  await opened(documentOf(HOUSE));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());

  await typed("Länge", "12,5");

  await expect.element(field("Länge")).toHaveValue("12,50");
  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await typed("Ost", "3");

  await expect.element(field("Ost")).toHaveValue("3,00");

  await userEvent.fill(field("Drehen um"), "90");
  await userEvent.keyboard("{Enter}");

  // A turn is no value of its own: the field empties, and the house runs north–south.
  await expect.element(field("Drehen um")).toHaveValue("");
  await expect.element(field("Breite")).toHaveValue("12,50");

  await userEvent.click(page.getByRole("button", { name: "90° nach links drehen" }));

  await expect.element(field("Länge")).toHaveValue("12,50");

  await typed("Traufhöhe", "4");

  await expect.element(field("Traufhöhe")).toHaveValue("4,00");
});

test("a length the engine refuses changes nothing and the inspector says why", async () => {
  await opened(
    documentOf(
      {
        op: "drawRectangle",
        corners: [
          [-2, 2],
          [2, -1],
        ],
        eaveHeight: 3,
      },
      {
        op: "drawRectangle",
        corners: [
          [2.4, 2],
          [6, -1],
        ],
        eaveHeight: 3,
      },
    ),
  );
  await chooseLevel("Gebäude");
  // House A's row comes first.
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());
  await typed("Länge", "5");

  await expect
    .element(page.getByRole("alert").getByText("Das Gebäude würde ein anderes berühren."))
    .toBeVisible();
  await expect.element(field("Länge")).toHaveValue("4,00");
});

/** A window on the house's south wall, edge 8 of the placed roof. */
const WINDOW: Operation = {
  op: "add",
  object: { kind: "opening", opening: "window" },
  place: { part: 2, edge: 8, offset: 4.4 },
};

test("what stands on a building opens as a list of its own: the openings by wall, a row picked drills to its page", async () => {
  await opened(documentOf(HOUSE, WINDOW));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Fenster und Türen 1/u }));

  await expect.element(page.getByRole("heading", { name: "Fenster und Türen" })).toBeVisible();
  await expect.element(page.getByText("Südwand · 10,00 m")).toBeVisible();

  await userEvent.click(page.getByRole("button", { name: /^Fenster 1 1,20 × 1,40 m/u }));

  await expect.element(page.getByRole("heading", { name: "Fenster 1" })).toBeVisible();
  await expect.element(field("Breite")).toHaveValue("1,20");
});

test("a page's ⋯ opens the object's menu, and its ＋ adds what stands on it", async () => {
  await opened(documentOf(HOUSE));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Haus\b/u }).first());
  await userEvent.click(page.getByRole("button", { name: "Mehr" }));

  await expect.element(page.getByRole("menuitem", { name: /^Löschen/u })).toBeVisible();
});

const last = () => page.getByRole("button", { name: /^Gebäude 14\b/u });

test("Back from an object's page returns to the list scrolled to its row, marked", async () => {
  // Fourteen houses in a row: the list is longer than the inspector.
  const houses = Array.from({ length: 14 }, (_, at) => ({
    ...HOUSE,
    corner: [at * 15 - 5, -4] as const,
  }));

  await opened(documentOf(...houses));
  await chooseLevel("Gebäude");

  await userEvent.click(last());
  await expect.element(page.getByRole("heading", { name: "Gebäude 14" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));
  // One page in the DOM: the page has slid away.
  await expect.poll(() => last().elements().length).toBe(1);

  await expect.element(last()).toHaveAttribute("aria-current", "true");

  const row = last().element().getBoundingClientRect();
  const list = page.getByRole("list", { name: "Objekte" }).element().closest(".overflow-y-auto");
  const shown = (list ?? document.body).getBoundingClientRect();

  expect(row.top).toBeGreaterThanOrEqual(shown.top);
  expect(row.bottom).toBeLessThanOrEqual(shown.bottom);
  // The mark is not a selection: nothing is selected.
  await expect.element(page.getByRole("heading", { name: "Gebäude 14" })).not.toBeInTheDocument();
});

test("Back from an opening, which has no row of its own, marks its building's Fenster und Türen row", async () => {
  await opened(documentOf(HOUSE, WINDOW));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Fenster und Türen 1/u }));
  await userEvent.click(page.getByRole("button", { name: /^Fenster 1 1,20 × 1,40 m/u }));
  await expect.element(page.getByRole("heading", { name: "Fenster 1" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  const group = page.getByRole("button", { name: /^Fenster und Türen 1/u });

  await expect.poll(() => group.elements().length).toBe(1);
  await expect.element(group).toHaveAttribute("aria-current", "true");
  // The other counted kinds, and the building, stay unmarked.
  await expect
    .element(page.getByRole("button", { name: /^Dachflächen 2/u }))
    .not.toHaveAttribute("aria-current");
  await expect
    .element(page.getByRole("button", { name: /^Haus\b/u }).first())
    .not.toHaveAttribute("aria-current");
});

test("the Back mark goes with the level: back on the same level later, nothing is marked", async () => {
  await opened(documentOf(HOUSE, WINDOW));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Fenster und Türen 1/u }));
  await userEvent.click(page.getByRole("button", { name: /^Fenster 1 1,20 × 1,40 m/u }));
  await expect.element(page.getByRole("heading", { name: "Fenster 1" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  const group = page.getByRole("button", { name: /^Fenster und Türen 1/u });

  await expect.element(group).toHaveAttribute("aria-current", "true");

  await chooseLevel("Module");
  await chooseLevel("Gebäude");

  await expect.element(group).toBeVisible();
  await expect.element(group).not.toHaveAttribute("aria-current");
});

test("the Back mark goes with the next selection, though it is let go of again", async () => {
  await opened(documentOf(HOUSE, WINDOW));
  await chooseLevel("Gebäude");
  await userEvent.click(page.getByRole("button", { name: /^Fenster und Türen 1/u }));
  await userEvent.click(page.getByRole("button", { name: /^Fenster 1 1,20 × 1,40 m/u }));
  await userEvent.click(page.getByRole("button", { name: "Gebäude", exact: true }));

  const group = page.getByRole("button", { name: /^Fenster und Türen 1/u });

  await expect.element(group).toHaveAttribute("aria-current", "true");

  // The house picked in the canvas, then nothing again: Escape lets it go.
  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const onRoof = [-3, 3 + Math.tan((35 * Math.PI) / 180) * 1.5, 2.5] as const;
  const [x, y] = pixelOf(OPENING, canvas, onRoof) ?? [0, 0];

  await press("mouse", [[canvas.left + x, canvas.top + y]]);
  await expect.element(page.getByRole("heading", { name: "Haus" })).toBeVisible();
  await userEvent.keyboard("{Escape}");

  await expect.element(group).toBeVisible();
  await expect.element(group).not.toHaveAttribute("aria-current");
});
