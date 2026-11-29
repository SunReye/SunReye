// The Modules level's module types (#957): each of the document's deleted from its button, each
// of the library's others added by value from its own. The controller's own cases are
// `module-inspector.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorTypes from "../../../../../../packages/builder/src/editor/EditorTypes.svelte";
import type { Entry } from "../../../../../../packages/builder/src/editor/editor.ts";
import { DATASHEET } from "./modules.harness.ts";

const OTHER = { ...DATASHEET, name: "AIKO-A440-MAH54Dw" };

test("a document's module type is deleted from its button, a library's added from its own", async () => {
  const entered: Entry[] = [];

  await render(EditorTypes, {
    types: [
      {
        id: 13,
        kind: "moduleType",
        name: "moduleType",
        number: 1,
        depth: 0,
        pickable: false,
        label: DATASHEET.name,
      },
    ],
    library: [OTHER],
    onenter: (entry: Entry) => {
      entered.push(entry);
    },
  });

  await page.getByRole("button", { name: `${DATASHEET.name} löschen` }).click();
  await page.getByRole("button", { name: OTHER.name }).click();

  expect(entered).toEqual([{ deleteType: 13 }, { moduleType: OTHER }]);
});
