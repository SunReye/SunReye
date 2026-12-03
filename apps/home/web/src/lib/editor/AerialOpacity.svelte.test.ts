// The model's opacity over the aerial image (ADR 33): the slider beside the toggle, from 20 % to
// 100 %, draws the model at it while the image shows; put away, the model is whole again.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { AERIAL, house, opened, toggle } from "./aerial.harness.ts";
import { onDesktop, played } from "./canvas.harness.ts";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const opacity = () => page.getByRole("slider", { name: "Deckkraft" });

test("while the image shows the model's opacity is offered, from 20 % to 100 %, and draws the model at it; hidden, it is gone and the model whole", async () => {
  const faded = vi.spyOn(Model.prototype, "fade");

  await opened({ aerial: AERIAL, document: house() });
  await userEvent.click(toggle());

  await expect.element(opacity()).toHaveAttribute("aria-valuenow", "100");
  await expect.element(opacity()).toHaveAttribute("aria-valuemin", "20");
  await expect.element(opacity()).toHaveAttribute("aria-valuemax", "100");

  await opacity().click();
  await userEvent.keyboard("{Home}");
  await expect.element(opacity()).toHaveAttribute("aria-valuenow", "20");
  await userEvent.keyboard("{ArrowRight}".repeat(6));
  played();

  await expect.element(opacity()).toHaveAttribute("aria-valuenow", "50");
  expect(faded).toHaveBeenLastCalledWith(0.5);

  await userEvent.click(toggle());
  played();

  expect(opacity().query()).toBeNull();
  expect(faded).toHaveBeenLastCalledWith(1);

  // Shown again, it starts whole: the choice is not kept.
  await userEvent.click(toggle());

  await expect.element(opacity()).toHaveAttribute("aria-valuenow", "100");
});

test("with no image lent there is no opacity slider", async () => {
  await opened({ document: house() });

  expect(opacity().query()).toBeNull();
});

test("in the view bar the slider is compact: its value stands beside it and a tooltip names it", async () => {
  await opened({ aerial: AERIAL, document: house() });
  await userEvent.click(toggle());

  const bar = page.getByRole("group", { name: "Ansicht" });

  await expect.element(bar.getByText("100 %", { exact: true })).toBeVisible();
  // No label stands in the bar: the tooltip says it.
  expect(bar.getByText("Deckkraft", { exact: true }).query()).toBeNull();

  await userEvent.hover(opacity());

  await expect
    .poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent?.trim())
    .toBe("Deckkraft");

  await opacity().click();
  await userEvent.keyboard("{Home}");

  await expect.element(bar.getByText("20 %", { exact: true })).toBeVisible();
});
