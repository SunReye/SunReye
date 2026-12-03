// The sun in the view bar (ADR 35 *The sun*, #1021): on every level a button shows the instant's
// time and opens the time slider in a popover, which tells no production; on Ertrag the docked
// slider stands in for it; without the plant's place it is greyed and says "Standort fehlt". The
// slider's own cases are `TimeSlider.svelte.test.ts`, the drawer on touch `SunTouch.svelte.test.ts`.
import "../../app.css";
import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { onDesktop } from "./canvas.harness.ts";
import { opened, NOT } from "./roof-map.harness.ts";

onDesktop();

afterEach(() => {
  localStorage.clear();
});

const TIMED = { ...NOT, name: "ertrag", time: true } as const;

const PLACE = { latitude: 52.52, longitude: 13.38 };

const timed = { timed: { place: PLACE, zone: "Europe/Berlin" } };

const sun = () =>
  page.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: /Sonne/u });

const slider = () => page.getByRole("slider", { name: "Uhrzeit" });

test("on a level that keeps no time the sun shows the instant's time and opens the slider, which moves it", async () => {
  await opened([NOT], timed);

  await expect.element(page.getByRole("group", { name: "Zeit" })).not.toBeInTheDocument();
  await userEvent.click(sun());
  await expect.element(page.getByRole("group", { name: "Zeit" })).toBeVisible();

  const at = slider().element().getAttribute("aria-valuetext") ?? "";

  expect(at).toMatch(/^\d\d:\d\d$/u);
  await expect.element(sun()).toHaveTextContent(at);
  // Production per string stays Ertrag's.
  await expect.element(page.getByText("Klarer Himmel")).not.toBeInTheDocument();

  slider().element().focus();
  await userEvent.keyboard("{ArrowLeft}");

  const moved = slider().element().getAttribute("aria-valuetext") ?? "";

  expect(moved).not.toBe(at);
  await expect.element(sun()).toHaveTextContent(moved);
});

test("on Ertrag the docked slider stands in for the sun's popover", async () => {
  await opened([TIMED], timed);

  await expect.element(page.getByRole("group", { name: "Zeit" })).toBeVisible();
  expect(sun().query()).toBeNull();
});

test("without the plant's place the sun is greyed and says Standort fehlt", async () => {
  await opened([NOT]);

  const missing = page
    .getByRole("group", { name: "Ansicht" })
    .getByRole("button", { name: /Standort fehlt/u });

  await expect.element(missing).toBeDisabled();
});
