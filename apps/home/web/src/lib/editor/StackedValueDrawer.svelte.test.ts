import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Editor } from "@sunreye/builder/editor";
import { finish } from "../motion/animations.harness.ts";
import { chooseLevel, keeping, wasm } from "./canvas.harness.ts";
import { documentFrom } from "./document.harness.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";
import { ROOF } from "./modules.harness.ts";

afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.viewport(414, 896);
  localStorage.clear();
});

test("the string input wheel opens over an inspector that stays fixed", async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await page.viewport(390, 844);
  await render(Editor, {
    wasm,
    document: documentFrom(
      wasm,
      ROOF,
      { op: "addString", name: "Süd" },
      { op: "set", ids: [13], property: "device", value: 1 },
      { op: "set", ids: [13], property: "input", value: 1 },
    ),
    devices: [{ id: 1, name: "Deye" }],
    store: keeping(),
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    refusal: (code: string) => code,
  });
  await chooseLevel("Strings");
  await page.getByRole("button", { name: "Inspektor aufziehen" }).click();
  await page.getByRole("button", { name: /^Süd\b/u }).click();
  await finish();

  const inspector = page.getByRole("complementary").element();
  const original = inspector.getBoundingClientRect();
  const picker = page.getByRole("dialog", { name: "Eingang" });

  await page.getByRole("button", { name: "Eingang 1" }).click();
  await expect.element(picker).toBeVisible();
  await finish();

  expect(inspector.getBoundingClientRect().width).toBeCloseTo(original.width, 0);
  expect(inspector.getBoundingClientRect().top).toBeCloseTo(original.top, 0);

  const wheel = picker.getByRole("spinbutton", { name: "Eingang" });

  await wheel.click();
  await userEvent.keyboard("{ArrowUp}");
  await expect.element(wheel).toHaveAttribute("aria-valuetext", "2");
  await picker.getByRole("button", { name: /^Übernehmen/u }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await finish();

  expect(inspector.getBoundingClientRect().width).toBeCloseTo(original.width, 0);
  expect(inspector.getBoundingClientRect().top).toBeCloseTo(original.top, 0);
  await expect.element(page.getByRole("button", { name: "Eingang 2" })).toBeVisible();
});
