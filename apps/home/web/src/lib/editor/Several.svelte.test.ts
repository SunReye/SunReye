// The page for several objects (#1026): what `set` takes for all of them is shown once, "gemischt"
// where they differ, and chosen once as a `set` of every id; each object is a row that selects it.
// The controller's own cases are `shared-values.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorSeveral from "../../../../../../packages/builder/src/editor/EditorSeveral.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";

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
  inspected: readonly ReturnType<typeof part>[],
): Promise<{ entered: Entry[]; selected: number[] }> {
  const entered: Entry[] = [];
  const selected: number[] = [];

  await render(EditorSeveral, {
    inspected,
    listed: ROWS,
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
