// An AC circuit's page (#1027): its name, renamed in one undo step, as a string's.
import "../../app.css";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorCircuitPage from "../../../../../../packages/builder/src/editor/EditorCircuitPage.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";

test("a circuit's page renames it", async () => {
  const entered: Entry[] = [];

  await render(EditorCircuitPage, {
    id: 25,
    name: "Garage",
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  const name = page.getByRole("textbox", { name: "Name" });

  await expect.element(name).toHaveValue("Garage");
  await userEvent.fill(name, "Carport");
  await userEvent.keyboard("{Tab}");

  expect(entered).toEqual([{ ids: [25], property: "name", value: "Carport" }]);
});
