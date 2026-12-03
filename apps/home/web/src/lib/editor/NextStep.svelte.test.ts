// The next step's chip over the canvas (ADR 31 *The next step is offered*, #1027): Fläche füllen
// for an empty roof face, and for one holding modules in no string how many with Automatisch
// verdrahten. The controller's cases are `next-step.test.ts`.
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorNextStep from "../../../../../../packages/builder/src/editor/EditorNextStep.svelte";
import type { NextStep } from "../../../../../../packages/builder/src/editor/next-step.ts";

function rendered(next: NextStep) {
  const asked: string[] = [];

  const shown = render(EditorNextStep, {
    next,
    onnext: (action: string) => {
      asked.push(action);
    },
  });

  return { asked, shown };
}

test("an empty roof face offers Fläche füllen", async () => {
  const { asked, shown } = rendered({ action: "fillFace" });

  await shown;
  await page.getByRole("button", { name: "Fläche füllen" }).click();

  expect(asked).toEqual(["fillFace"]);
});

test("a roof face holding modules in no string says how many and offers Automatisch verdrahten", async () => {
  const { asked, shown } = rendered({ action: "wire.auto.11", modules: 24 });

  await shown;
  await expect.element(page.getByText("24 Module ohne String")).toBeVisible();
  await page.getByRole("button", { name: "Automatisch verdrahten" }).click();

  expect(asked).toEqual(["wire.auto.11"]);
});
