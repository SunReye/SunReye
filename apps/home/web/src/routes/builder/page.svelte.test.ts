// Home's builder route (#922): it mounts the editor on the geometry engine, opened on the stored
// document, and a Save writes through the core's layout route.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { press } from "../../lib/editor/pointer.harness.ts";
import { onCanvas, onDesktop, played, watched } from "../../lib/editor/canvas.harness.ts";
import { settle } from "../../lib/motion/clock.harness.ts";
import { problem } from "../../lib/api/core.harness.ts";
import { emptyCore, fakeCore, keepOffline, noLayout } from "../route.harness.ts";
import Page from "./+page.svelte";

keepOffline();

onDesktop();

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * A core that keeps the layout it was last sent and reads it back as sent, without warnings: the
 * route reads only what a change holds too, its strings and its document, and the warnings a
 * layout answers with. It knows nothing else.
 */
function keeping() {
  const puts: string[] = [];

  const core = () =>
    fakeCore(async (request) => {
      if (!new URL(request.url).pathname.endsWith("/api/v1/layout"))
        return problem(404, "not.found");

      if (request.method === "PUT") puts.push(await request.text());

      const stored = puts.at(-1);

      return stored === undefined
        ? noLayout()
        : new Response(stored.replace(/\}$/u, ',"warnings":[]}'), {
            headers: { "content-type": "application/json" },
          });
    });

  return { puts, core };
}

/** Until the editor's tools show: its engine is loaded and its scene opened. */
async function opened(): Promise<void> {
  await settle(() => page.getByRole("toolbar", { name: "Werkzeuge" }).query() !== null);
  played();
}

test("without WebGL2 the route points to the form", async () => {
  // No context at all: the route asks only for WebGL2.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

  const screen = await render(Page, { context: emptyCore() });

  await expect
    .element(screen.getByRole("link", { name: "Die PV-Anlage im Formular beschreiben" }))
    .toHaveAttribute("href", "#/");
  expect(screen.getByLabelText("Gebäude-Editor").query()).toBeNull();
});

test("a building drawn in Gebäude zeichnen and saved is there again when the builder opens", async () => {
  const drawn = watched();
  const { puts, core } = keeping();
  const first = await render(Page, { context: core() });

  await opened();

  // The empty scene: the floor and what else the studio draws, in each frame.
  const empty = drawn();

  await userEvent.keyboard("b");
  await press("mouse", [onCanvas(0.4, 0.6)]);
  await press("mouse", [onCanvas(0.6, 0.6)]);
  await press("mouse", [onCanvas(0.6, 0.75)]);

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .toBeVisible();

  await userEvent.click(page.getByRole("button", { name: "Speichern" }));

  await expect
    .element(page.getByRole("status", { name: "Ungespeicherte Änderungen" }))
    .not.toBeInTheDocument();
  expect(puts).toHaveLength(1);
  expect(puts[0]).toContain(String.raw`\"buildings\":[{\"id\":1,`);

  await first.unmount();
  played();
  drawn();
  await render(Page, { context: core() });
  await opened();

  // The house saved: its four walls and roof are drawn on top of what an empty scene draws.
  const reopened = drawn();

  expect(reopened.frames).toBeGreaterThan(0);
  expect(reopened.meshes / reopened.frames).toBeGreaterThan(
    empty.meshes / Math.max(empty.frames, 1),
  );
  expect(page.getByRole("status", { name: "Ungespeicherte Änderungen" }).query()).toBeNull();
});
