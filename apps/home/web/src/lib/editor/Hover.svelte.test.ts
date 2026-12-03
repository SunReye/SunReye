// The chip that names what a click would pick on another level (ADR 31 *Hover*, #1018).
import "../../app.css";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import EditorHover from "../../../../../../packages/builder/src/editor/EditorHover.svelte";

test("the hover chip names the object by its kind, beside the pointer", async () => {
  await render(EditorHover, { hover: { kind: "battery", at: [100, 80] } });

  const chip = page.getByRole("status");

  await expect.element(chip).toHaveTextContent("Batteriespeicher");
});
