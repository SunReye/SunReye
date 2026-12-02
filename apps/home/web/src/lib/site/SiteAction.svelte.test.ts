// "Load site from public data" (ADR 33): the admin's opt-in, one dialog from the builder's
// Surroundings level and the plant settings. Only an admin sees it; nothing is fetched or stored
// before the admin confirms; the dialog has no geocoding and asks the browser for no position.
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import "../../app.css";

import { connect } from "../api/core.ts";
import SiteAction from "./SiteAction.svelte";
import { dialog, testCore } from "./site.harness.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

test("a viewer is offered nothing", async () => {
  const transport = testCore(true);
  const screen = await render(SiteAction, { core: connect(transport) });

  await expect.poll(() => transport.calls).toEqual(["GET /api/v1/site"]);
  expect(screen.container.textContent).toBe("");
});

test("the dialog says what is fetched and from whom, and asks for no position of the browser", async () => {
  const geolocation = vi.spyOn(navigator.geolocation, "getCurrentPosition");
  const transport = testCore();
  const screen = await render(SiteAction, { core: connect(transport) });

  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();

  await expect.element(dialog().getByText(/Luftbild von 500 m/u)).toBeVisible();
  await expect.element(dialog().getByText(/Vorerst: Hessen/u)).toBeVisible();
  await expect.element(dialog().getByLabelText("Breitengrad")).toHaveValue("50.08");
  expect(page.getByRole("button", { name: /Standort verwenden/u }).query()).toBeNull();
  expect(geolocation).not.toHaveBeenCalled();
  // Opening the dialog stores and fetches nothing.
  expect(transport.calls.filter((call) => /^(PUT|POST|DELETE)/u.test(call))).toEqual([]);
});

test("confirming opts in with the exact position typed", async () => {
  const transport = testCore();
  const screen = await render(SiteAction, { core: connect(transport) });
  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();

  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "50,08263");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "8.24158");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();

  await expect
    .poll(() => transport.calls.at(-1))
    .toBe('PUT /api/v1/site {"latitude":50.08263,"longitude":8.24158}');
  await expect.element(dialog()).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten", exact: true }))
    .toBeVisible();
});

test("a position in no region is refused in the dialog, which stays open", async () => {
  const transport = testCore();
  const screen = await render(SiteAction, { core: connect(transport) });
  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();

  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "52.52");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "13.38");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();

  await expect
    .element(dialog().getByRole("alert"))
    .toHaveTextContent("Für diese Position hat Home keine öffentlichen Umgebungsdaten.");
});

test("an opted-in admin sees the exact position and can opt out", async () => {
  const transport = testCore();
  const screen = await render(SiteAction, { core: connect(transport) });
  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();
  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "50.08263");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "8.24158");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();
  await expect.element(dialog()).not.toBeInTheDocument();

  await screen
    .getByRole("button", { name: "Umgebung aus öffentlichen Daten", exact: true })
    .click();

  await expect.element(page.getByText(/50.08263, 8.24158/u)).toBeVisible();
  await page.getByRole("button", { name: "Öffentliche Daten nicht mehr nutzen" }).click();

  await expect
    .element(screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }))
    .toBeVisible();
  expect(transport.calls).toContain("DELETE /api/v1/site");
});
