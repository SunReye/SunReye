// The page for several objects (#1026): what `set` takes for all of them is shown once, "gemischt"
// where they differ, and chosen once as a `set` of every id; each object is a row that selects it.
// The controller's own cases are `shared-values.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { selectChoice } from "./choice.harness.ts";
import { render } from "vitest-browser-svelte";
import EditorSeveral from "../../../../../../packages/builder/src/editor/EditorSeveral.svelte";
import type { Entry, View } from "../../../../../../packages/builder/src/editor/editor.ts";

const part = (id: number, roofColour?: string) =>
  ({
    id,
    kind: "part",
    values: {
      kind: "part",
      eaveHeight: 3,
      ridgeHeight: 6,
      ...(roofColour !== undefined && { roofColour }),
    },
  }) as const;

const ROWS = [
  { id: 1, kind: "building", name: "building", number: 1, depth: 0, pickable: true, part: 2 },
  { id: 12, kind: "building", name: "building", number: 2, depth: 0, pickable: true, part: 13 },
] as const;

async function shown(
  inspected: View["inspected"],
): Promise<{ entered: Entry[]; selected: number[] }> {
  const entered: Entry[] = [];
  const selected: number[] = [];

  await render(EditorSeveral, {
    inspected,
    listed: ROWS,
    types: [{ id: 5, name: "Panel 400" }],
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
    onselect: (id: number) => {
      selected.push(id);
    },
    onhover: () => {},
  });

  return { entered, selected };
}

test("two parts whose roof colours differ say gemischt, and a swatch chosen sets both at once", async () => {
  const { entered } = await shown([part(2, "#9c3b26"), part(13)]);

  await expect.element(page.getByText(/Dachfarbe.*gemischt/u)).toBeVisible();
  await page.getByRole("radio", { name: "Anthrazit" }).click();

  expect(entered).toEqual([{ ids: [2, 13], property: "roofColour", value: "#383e42" }]);
});

test("each object is a row, named as its level names it, and one tapped is selected alone", async () => {
  const { selected } = await shown([part(2), part(13)]);

  await expect.element(page.getByText(/gemischt/u)).not.toBeInTheDocument();
  await page.getByRole("button", { name: /^Gebäude 2\b/u }).click();

  expect(selected).toEqual([13]);
  await expect.element(page.getByRole("button", { name: /^Haus\b/u })).toBeVisible();
});

const face = (id: number, setback: number) =>
  ({
    id,
    kind: "face",
    values: { kind: "face", pitch: 30, area: 40, moduleArea: 38, setback },
  }) as const;

test("two roof faces whose setbacks differ say gemischt, and a setback typed once sets both", async () => {
  const { entered } = await shown([face(11, 0.3), face(22, 0.5)]);
  const field = page.getByRole("textbox", { name: "Abstand zum Rand" });

  await expect.element(field).toHaveAttribute("placeholder", "gemischt");
  await field.fill("0,4");
  field.element().dispatchEvent(new Event("change", { bubbles: true }));

  expect(entered).toEqual([{ ids: [11, 22], property: "setback", value: 0.4 }]);
});

const rack = (id: number, orientation: "portrait" | "landscape") =>
  ({
    id,
    kind: "rackField",
    values: {
      kind: "rackField",
      centre: [5, 4],
      width: 4.6,
      length: 4.3,
      turn: 0,
      moduleType: 5,
      orientation,
      backToBack: false,
      tilt: 15,
      spacing: 1.5,
      modules: [],
      needsNewPlace: false,
    },
  }) as const;

test("two rack fields share their tilt, and an orientation chosen once turns both", async () => {
  const { entered } = await shown([rack(13, "portrait"), rack(22, "landscape")]);

  await expect
    .element(page.getByRole("button", { name: "Ausrichtung" }))
    .toHaveTextContent("gemischt");
  await expect
    .element(page.getByRole("textbox", { name: "Neigung der Module" }))
    .toHaveValue("15,0");
  await selectChoice("Ausrichtung", "Hochkant");

  expect(entered).toEqual([{ ids: [13, 22], property: "orientation", value: "portrait" }]);
});

const car = (id: number, colour?: string) =>
  ({
    id,
    kind: "carPlace",
    values: {
      kind: "carPlace",
      place: {
        corner: [0, 0],
        width: 2.5,
        length: 5,
        rotation: 0,
        ...(colour !== undefined && { colour }),
      },
      along: [1, 0],
      car: { at: [0, 0, 0], forward: [0, 1], label: [0, 2.5, 0] },
    },
  }) as const;

test("two car places share their car's colour, chosen once for both", async () => {
  const { entered } = await shown([car(3, "#a3221c"), car(4)]);

  await expect.element(page.getByText(/gemischt/u)).toBeVisible();
  await page.getByRole("radio", { name: "Blau" }).click();

  expect(entered).toEqual([{ ids: [3, 4], property: "colour", value: "#1f3f73" }]);
});
