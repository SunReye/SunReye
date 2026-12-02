// The site's load in the dialog (ADR 33): its progress and why it failed, when the site was last
// loaded and "Reload site", and a restored Home that is opted in with nothing loaded. The core is a
// fake and time is the test's.
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import "../../app.css";
import { connect } from "../api/core.ts";
import SiteAction from "./SiteAction.svelte";
import { clock, dialog, optInThrough, testCore } from "./site.harness.ts";

test("a load that runs shows its progress in the dialog, which closes when it is done", async () => {
  const time = clock();

  await optInThrough(testCore(false, { running: 2 }), time);
  await expect
    .element(
      dialog()
        .getByRole("status")
        .getByText(/Luftbild wird geladen/u),
    )
    .toBeVisible();

  // Each tick is one read of the status: two find it running, the third finds it done.
  await expect
    .poll(() => {
      time.tick();

      return dialog().query();
    })
    .toBeNull();
});

test("a load that fails says why in the dialog, and the site stands as it was", async () => {
  const time = clock();

  await optInThrough(testCore(false, { running: 1, ending: "network" }), time);
  await expect.element(dialog().getByRole("status")).toBeVisible();

  await expect
    .poll(() => {
      time.tick();

      return dialog().getByRole("alert").query();
    })
    .not.toBeNull();
  const alert = dialog().getByRole("alert");

  await expect
    .element(alert.getByText(/der Dienst des Landes ist nicht erreichbar/u))
    .toBeVisible();
  await expect.element(alert.getByText(/Nichts wurde geändert/u)).toBeVisible();
  // Not opted in: the opt-in form is offered again.
  await expect.element(dialog().getByRole("button", { name: "Umgebung laden" })).toBeVisible();
});

test("an opted-in dialog shows when the site was last loaded and reloads it on the admin's word", async () => {
  const transport = testCore(false, { running: 0 });
  const screen = await render(SiteAction, { core: connect(transport) });
  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();
  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "50.08263");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "8.24158");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();
  await expect.element(dialog()).not.toBeInTheDocument();
  await screen
    .getByRole("button", { name: "Umgebung aus öffentlichen Daten", exact: true })
    .click();

  await expect.element(dialog().getByText(/Zuletzt geladen am .*2026/u)).toBeVisible();
  // Opening the dialog fetches nothing: only the button does.
  expect(transport.calls.some((call) => call.startsWith("POST /api/v1/site/reload"))).toBe(false);
  await dialog().getByRole("button", { name: "Umgebung neu laden" }).click();

  await expect
    .poll(() => transport.calls.filter((call) => call === "POST /api/v1/site/reload"))
    .toHaveLength(1);
});

test("a restored Home, opted in but with nothing loaded, says so and offers the load without fetching by itself", async () => {
  const transport = testCore(false, { restored: true });
  const screen = await render(SiteAction, { core: connect(transport) });
  await screen
    .getByRole("button", { name: "Umgebung aus öffentlichen Daten", exact: true })
    .click();

  await expect.element(dialog().getByText("Noch nicht geladen.")).toBeVisible();
  expect(transport.calls.filter((call) => /^(PUT|POST|DELETE)/u.test(call))).toEqual([]);
  expect(dialog().getByRole("button", { name: "Umgebung neu laden" }).query()).toBeNull();
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();

  await expect
    .poll(() => transport.calls.filter((call) => call === "POST /api/v1/site/reload"))
    .toHaveLength(1);
});
