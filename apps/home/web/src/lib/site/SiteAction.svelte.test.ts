// "Load site from public data" (ADR 33): the admin's opt-in, one dialog from the builder's
// Surroundings level and the plant settings. Only an admin sees it; nothing is fetched or stored
// before the admin confirms; the dialog has no geocoding and asks the browser for no position.
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import "../../app.css";
import { connect, type Transport } from "../api/core.ts";
import SiteAction from "./SiteAction.svelte";

const ROUNDED = { latitude: 50.08, longitude: 8.24 };

/** What the core answers: a location, the site, or a refusal. */
type Body =
  | Readonly<{ latitude: number; longitude: number }>
  | Readonly<{
      optedIn: boolean;
      regions: readonly string[];
      load: Readonly<{ state: string; stage?: string; reason?: string }>;
    }>
  | Readonly<{ status: number; code: string }>;

function json(status: number, body: Body, type = "application/json"): Response {
  return Response.json(body, { status, headers: { "content-type": type } });
}

const problem = (status: number, code: string): Response =>
  json(status, { status, code }, "application/problem+json");

const isPosition = (value: unknown): value is typeof ROUNDED =>
  value instanceof Object && "latitude" in value && "longitude" in value;

/** The position a request body holds. */
function positionIn(body: string): typeof ROUNDED | undefined {
  const sent: unknown = JSON.parse(body);

  return isPosition(sent) ? sent : undefined;
}

type LoadBody = Readonly<{ state: string; stage?: string; reason?: string }>;

/** The load after an opt-in: it runs for `running` reads of the site, then ends as `ending` says,
 * `ok` or failed for that reason. */
function loadAfter(running: number, ending: string) {
  let started = false;
  let reads = 0;

  return {
    start: (): void => {
      started = true;
      reads = 0;
    },
    /** The load as the site's next read finds it; `failed` once it ends so. */
    read: (failed: () => void): LoadBody => {
      if (!started) return { state: "idle" };

      if (reads < running) {
        reads += 1;

        return { state: "running", stage: "aerial" };
      }

      if (ending === "ok") return { state: "idle" };

      failed();

      return { state: "failed", reason: ending };
    },
  };
}

/** A core with a site context: `viewer` is refused it, a place off Hessen (the test's Berlin) is in
 * no region. A load that fails leaves the opt-in not taken (ADR 33). `running` reads of the site,
 * the opt-in's own the first, find the load running. */
function testCore(
  viewer = false,
  { running = 0, ending = "ok" }: Readonly<{ running?: number; ending?: string }> = {},
): Transport & { readonly calls: string[] } {
  const calls: string[] = [];
  let optedIn = false;
  let location = ROUNDED;
  const loading = loadAfter(running, ending);

  const rollback = () => {
    optedIn = false;
    location = ROUNDED;
  };

  return {
    base: "http://core.test/",
    calls,
    fetch: async (request) => {
      const body = await request.text();
      const route = `${request.method} ${new URL(request.url).pathname}`;

      calls.push(body === "" ? route : `${route} ${body}`);

      if (viewer) return problem(403, "auth.forbidden");

      if (route === "GET /api/v1/location") return json(200, location);

      if (route === "PUT /api/v1/site") {
        const sent = positionIn(body);

        if (sent === undefined) return problem(400, "request.body");

        if (sent.latitude >= 52) return problem(422, "site.no-region");

        [optedIn, location] = [true, sent];
        loading.start();
      }

      if (route === "DELETE /api/v1/site") rollback();

      const load = loading.read(rollback);

      return json(200, { optedIn, regions: ["Hessen"], load });
    },
  };
}

const dialog = () => page.getByRole("dialog", { name: "Umgebung aus öffentlichen Daten laden" });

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

/** Time the test moves on: what waits on it runs when `tick` is called, in the order asked. */
function clock() {
  const waiting: (() => void)[] = [];

  return {
    after: (_ms: number, then: () => void) => {
      waiting.push(then);

      return () => {
        const at = waiting.indexOf(then);

        if (at >= 0) waiting.splice(at, 1);
      };
    },
    tick: () => {
      for (const then of waiting.splice(0)) then();
    },
  };
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the test's own core.
async function optInThrough(transport: Transport, time: ReturnType<typeof clock>): Promise<void> {
  const screen = await render(SiteAction, { core: connect(transport), after: time.after });

  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();
  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "50.08263");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "8.24158");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();
}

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
