// A phone's width (ADR 35 *Three conditions*, #1029): the level button top left; the compass and
// one view button top right, whose drawer holds the cameras, the sun, the weather and Ertrag's time
// slider, and the aerial toggle; undo lower right, and no "+". The page is a phone's: 414 px wide,
// with a mouse, so the drawer is the width's, not touch's.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor, fetchWasm, type Store } from "@sunreye/builder/editor";
import { openEngine } from "@sunreye/scene";
import { keepOpening } from "./canvas.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { NOT, opened, RUN } from "./roof-map.harness.ts";
import { settle } from "../motion/clock.harness.ts";

afterEach(async () => {
  localStorage.clear();
  await page.viewport(414, 896);
});

/** Ertrag's: keeps time and draws the map. */
const TIMED = {
  name: "ertrag",
  pickable: ["face"],
  modes: ["select"],
  map: true,
  time: true,
} as const;

const TIMING = { timed: { place: { latitude: 52.52, longitude: 13.38 }, zone: "Europe/Berlin" } };

const view = () => page.getByRole("button", { name: "Ansicht", exact: true });
const drawer = () => page.getByRole("dialog", { name: "Ansicht" });

test("the compass and one view button stand at the top right, undo lower right, and there is no + and no bar", async () => {
  await opened([NOT], TIMING);
  await expect.element(view()).toBeVisible();

  const canvas = page.getByLabelText("Gebäude-Editor").element().getBoundingClientRect();
  const button = view().element().getBoundingClientRect();

  const compass = page
    .getByRole("button", { name: /^Kompass/u })
    .element()
    .getBoundingClientRect();

  const undo = page.getByRole("button", { name: "Rückgängig" }).element().getBoundingClientRect();

  expect(button.top - canvas.top).toBeLessThan(24);
  expect(canvas.right - button.right).toBeLessThan(24);
  expect(compass.right).toBeLessThanOrEqual(button.left);
  expect(undo.top).toBeGreaterThan(canvas.top + canvas.height / 2);
  expect(canvas.right - undo.right).toBeLessThan(24);
  await expect
    .element(page.getByRole("button", { name: "Hinzufügen", exact: true }))
    .not.toBeInTheDocument();
  await expect.element(page.getByRole("group", { name: "Ansicht" })).not.toBeInTheDocument();
});

test("the view drawer holds the cameras, the sun and the weather, and a camera chosen there turns the view", async () => {
  await opened([NOT], TIMING);
  await userEvent.click(view());

  await expect.element(drawer()).toBeVisible();
  await expect.element(drawer().getByRole("group", { name: "Zeit" })).toBeVisible();
  await expect.element(drawer().getByText("Wetter", { exact: true })).toBeVisible();

  await userEvent.click(drawer().getByRole("radio", { name: "2D" }));

  await expect.element(drawer().getByRole("radio", { name: "2D" })).toBeChecked();
});

test("without the plant's place the drawer says the sun has no place", async () => {
  await opened([NOT]);
  await userEvent.click(view());

  await expect.element(drawer().getByText("Standort fehlt")).toBeVisible();
});

test("Ertrag's time slider is in the drawer, not above the canvas's lower edge", async () => {
  await opened([TIMED], { ...TIMING, run: RUN });
  await expect.element(view()).toBeVisible();

  expect(page.getByRole("group", { name: "Zeit" }).query()).toBeNull();

  await userEvent.click(view());

  await expect.element(drawer().getByRole("group", { name: "Zeit" })).toBeVisible();
});

const store: Store = {
  save: () => Promise.resolve({ appliesFrom: "2026-12-02T00:00:00Z", warnings: [] }),
};

const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==";

/** A house, so the scene has a building and the sheet starts down. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the engine's WASM exports, a handle.
function house(wasm: WebAssembly.Exports): string {
  const engine = openEngine(wasm);

  engine.apply({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] });

  const stored = engine.save();

  if (stored instanceof Object) throw new TypeError(stored.refused.code);

  return stored;
}

test("the aerial toggle is in the drawer, and brings the image and puts it away", async () => {
  keepOpening();

  const wasm = await fetchWasm();

  await render(Editor, {
    wasm,
    document: house(wasm),
    store,
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
    aerial: {
      url: PICTURE,
      corners: [
        [-50, -50],
        [50, -50],
        [50, 50],
        [-50, 50],
      ],
      credit: "© Karte",
    },
  });
  await settle(() => page.getByRole("toolbar").query() !== null);
  await userEvent.click(view());

  const toggle = drawer().getByRole("button", { name: "Luftbild", exact: true });

  await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(toggle);

  await expect.element(toggle).toHaveAttribute("aria-pressed", "true");
  await expect.element(page.getByText("© Karte")).toBeInTheDocument();
  // While it shows, the model's opacity over it sits under the toggle.
  await expect
    .element(drawer().getByRole("slider", { name: "Deckkraft" }))
    .toHaveAttribute("aria-valuenow", "100");
  // Its row says what it is and its value beside the slider.
  await expect.element(drawer().getByText("Deckkraft", { exact: true })).toBeVisible();
  await expect.element(drawer().getByText("100 %", { exact: true })).toBeVisible();

  await userEvent.click(toggle);

  await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
  await expect.element(drawer().getByRole("slider", { name: "Deckkraft" })).not.toBeInTheDocument();
  expect(page.getByText("© Karte").query()).toBeNull();
});

test.each(["Tag", "Jahr"])(
  "the drawer's sun plays %s under its word, not as an icon like the other",
  async (word) => {
    await opened([NOT], TIMING);
    await userEvent.click(view());

    const button = drawer().getByRole("button", { name: `${word} abspielen` });

    await expect.element(button).toBeVisible();
    await expect.element(button.getByText(word, { exact: true })).toBeVisible();

    // Drawn, not read to a screen reader only: the word has a width of its own.
    const shown = button.getByText(word, { exact: true }).element().getBoundingClientRect();

    expect(shown.width).toBeGreaterThan(10);
  },
);
