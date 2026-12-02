// The test core of the site context's dialogs (ADR 33): a core that opts in, loads, fails, reloads
// and is restored as a test says, and the time a test moves on.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the test core's own state and transport. */
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { connect, type Transport } from "../api/core.ts";
import SiteAction from "./SiteAction.svelte";

export const ROUNDED = { latitude: 50.08, longitude: 8.24 };

/** What the core answers: a location, the site, or a refusal. */
type Body =
  | Readonly<{ latitude: number; longitude: number }>
  | Readonly<{
      optedIn: boolean;
      regions: readonly string[];
      load: Readonly<{ state: string; stage?: string; reason?: string }>;
      loadedAt?: string;
    }>
  | Readonly<{ status: number; code: string }>;

function json(status: number, body: Body, type = "application/json"): Response {
  return Response.json(body, { status, headers: { "content-type": type } });
}

export const problem = (status: number, code: string): Response =>
  json(status, { status, code }, "application/problem+json");

const isPosition = (value: unknown): value is typeof ROUNDED =>
  value instanceof Object && "latitude" in value && "longitude" in value;

/** The position a request body holds. */
function positionIn(body: string): typeof ROUNDED | undefined {
  const sent: unknown = JSON.parse(body);

  return isPosition(sent) ? sent : undefined;
}

type LoadBody = Readonly<{ state: string; stage?: string; reason?: string }>;

/** When the test core's image was fetched. */
const LOADED_AT = "2026-12-02T12:00:00Z";

/** The load after an opt-in: it runs for `running` reads of the site, then ends as `ending` says,
 * `ok` or failed for that reason. */
function loadAfter(running: number, ending: string) {
  let started = false;
  let loaded = false;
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

      if (ending === "ok") {
        loaded = true;

        return { state: "idle" };
      }

      failed();

      return { state: "failed", reason: ending };
    },
    /** When the stored image was fetched; none before a load ended well. */
    loadedAt: (): string | undefined => (loaded ? LOADED_AT : undefined),
  };
}

const loaded = (loadedAt: string | undefined) => (loadedAt === undefined ? {} : { loadedAt });

/** What the test core holds of the site. */
interface Held {
  optedIn: boolean;
  location: typeof ROUNDED;
}

/** The opt-in's answer where it is refused; none where it is taken (and then `held` has it). */
function opted(held: Held, body: string): Response | undefined {
  const sent = positionIn(body);

  if (sent === undefined) return problem(400, "request.body");

  if (sent.latitude >= 52) return problem(422, "site.no-region");

  [held.optedIn, held.location] = [true, sent];

  return undefined;
}

/** A core with a site context: `viewer` is refused it, a place off Hessen (the test's Berlin) is in
 * no region. A load that fails leaves the opt-in not taken (ADR 33). `running` reads of the site,
 * the opt-in's own the first, find the load running. */
export function testCore(
  viewer = false,
  {
    running = 0,
    ending = "ok",
    restored = false,
  }: Readonly<{ running?: number; ending?: string; restored?: boolean }> = {},
): Transport & { readonly calls: string[] } {
  const calls: string[] = [];
  const held: Held = { optedIn: restored, location: ROUNDED };
  const loading = loadAfter(running, ending);

  const rollback = () => {
    [held.optedIn, held.location] = [false, ROUNDED];
  };

  return {
    base: "http://core.test/",
    calls,
    fetch: async (request) => {
      const body = await request.text();
      const route = `${request.method} ${new URL(request.url).pathname}`;

      calls.push(body === "" ? route : `${route} ${body}`);

      if (viewer) return problem(403, "auth.forbidden");

      if (route === "GET /api/v1/location") return json(200, held.location);

      if (route === "PUT /api/v1/site") {
        const refused = opted(held, body);

        if (refused !== undefined) return refused;
      }

      if (route === "PUT /api/v1/site" || route === "POST /api/v1/site/reload") loading.start();

      if (route === "DELETE /api/v1/site") rollback();

      const load = loading.read(rollback);

      return json(200, {
        optedIn: held.optedIn,
        regions: ["Hessen"],
        load,
        ...loaded(loading.loadedAt()),
      });
    },
  };
}

export const dialog = () =>
  page.getByRole("dialog", { name: "Umgebung aus öffentlichen Daten laden" });

/** Time the test moves on: what waits on it runs when `tick` is called, in the order asked. */
export function clock() {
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

export async function optInThrough(
  transport: Transport,
  time: ReturnType<typeof clock>,
): Promise<void> {
  const screen = await render(SiteAction, { core: connect(transport), after: time.after });

  await screen.getByRole("button", { name: "Umgebung aus öffentlichen Daten laden" }).click();
  await userEvent.fill(dialog().getByLabelText("Breitengrad"), "50.08263");
  await userEvent.fill(dialog().getByLabelText("Längengrad"), "8.24158");
  await dialog().getByRole("button", { name: "Umgebung laden" }).click();
}
