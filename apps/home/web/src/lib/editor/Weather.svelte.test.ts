// The weather button in the view bar (ADR 23 *Builder*, amended 2026-12-02, #1022): its popover
// switches Gespeichert, on by default, and the layers, which show the stored weather while it is
// on and switch it off when one changes; Schnee brings lying snow; the button shows an icon of
// the combination and a dot while a trial stands in. The controller's cases are
// `weather.test.ts`, the drawer on touch `SunTouch.svelte.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { onDesktop } from "./canvas.harness.ts";
import { opened, NOT } from "./roof-map.harness.ts";

onDesktop();

afterEach(() => {
  localStorage.clear();
});

const button = () =>
  page.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: /^Wetter/u });

const stored = () => page.getByRole("checkbox", { name: "Gespeichert" });

test("the stored weather stands by default, its layers shown and switched off by a change", async () => {
  await opened([NOT]);
  await userEvent.click(button());

  await expect.element(stored()).toBeChecked();
  // With no weather lent the instant is clear and dry.
  await expect.element(page.getByRole("radio", { name: "Klar" })).toBeChecked();
  await expect.element(page.getByRole("radio", { name: "Kein" })).toBeChecked();
  await expect.element(button()).toHaveAttribute("data-trial", "false");

  await userEvent.click(page.getByRole("radio", { name: "Schnee" }));

  await expect.element(stored()).not.toBeChecked();
  await expect.element(page.getByRole("checkbox", { name: "Schnee liegt" })).toBeChecked();
  await expect.element(button()).toHaveAttribute("data-trial", "true");
  await expect.element(button()).toHaveAccessibleName("Wetter: Probewetter");

  await userEvent.click(page.getByRole("radio", { name: "Gewitter" }));
  await userEvent.click(page.getByRole("checkbox", { name: "Nebel" }));

  await expect.element(page.getByRole("radio", { name: "Gewitter" })).toBeChecked();
  await expect.element(page.getByRole("checkbox", { name: "Nebel" })).toBeChecked();

  await userEvent.click(stored());

  await expect.element(stored()).toBeChecked();
  await expect.element(page.getByRole("radio", { name: "Klar" })).toBeChecked();
  await expect.element(button()).toHaveAttribute("data-trial", "false");
});
