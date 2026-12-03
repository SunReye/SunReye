// The view bar's sun and weather on touch (ADR 35 *The sun*, ADR 23 *Builder*, ADR 21, #1021,
// #1022): each opens a drawer, not a popover. The file emulates touch, so it runs in a tab of its
// own (touch-tests.ts).
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { opened, NOT } from "./roof-map.harness.ts";

afterEach(async () => {
  await page.viewport(414, 896);
  localStorage.clear();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

test("on touch the sun opens the time slider in a drawer", async () => {
  // A tablet's width: on a phone's the sun and weather are in the view drawer (PhoneChrome).
  await page.viewport(1024, 768);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await opened([NOT], {
    timed: { place: { latitude: 52.52, longitude: 13.38 }, zone: "Europe/Berlin" },
  });

  await userEvent.click(
    page.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: /Sonne/u }),
  );

  const drawer = page.getByRole("dialog", { name: "Sonne" });

  await expect.element(drawer).toBeVisible();
  await expect.element(drawer.getByRole("group", { name: "Zeit" })).toBeVisible();
});

test("on touch the weather opens its layers in a drawer", async () => {
  // A tablet's width: on a phone's the sun and weather are in the view drawer (PhoneChrome).
  await page.viewport(1024, 768);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await opened([NOT]);

  await userEvent.click(
    page.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: /^Wetter/u }),
  );

  const drawer = page.getByRole("dialog", { name: "Wetter" });

  await expect.element(drawer).toBeVisible();
  await expect.element(drawer.getByRole("checkbox", { name: "Gespeichert" })).toBeChecked();
});
