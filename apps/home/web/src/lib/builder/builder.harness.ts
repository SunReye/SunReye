// Shared by the builder's component tests: the crate, a module type, the plant's devices, a core
// that answers layout changes, and the inspector's moves.
import { cdp, page } from "vitest/browser";
import { connect, type ModuleType, type Transport } from "../api/core.ts";
import { emptyDraft, type Draft } from "@sunreye/builder/frame";
import { fillGrid } from "../../../../../../packages/builder/src/builder/modules.ts";
import { onView, presetView, type View } from "./projection.harness.ts";
import { fetchPv } from "@sunreye/builder/canvas";
import { homeBuilder } from "./host.ts";
import { fill } from "../../../../../../packages/builder/src/builder/templates.ts";

export { press, tap } from "./pointer.harness.ts";

export { settle } from "../motion/clock.harness.ts";

export { undrawn } from "./undrawn.harness.ts";

export const pv = await fetchPv();

/** The builder's core, records and host as Home's builder route makes them of its core, here over
 * `transport`. */
export function hosted(transport: Transport) {
  const core = connect(transport);

  return { core, ...homeBuilder(core) };
}

export const MODULE: ModuleType = {
  id: 7,
  name: "Owner 400",
  pmax: 400,
  vmp: 34,
  imp: 11.76,
  voc: 41,
  isc: 12.5,
  powerCoefficient: -0.35,
  voltageCoefficient: -0.27,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.722,
  bypassDiodes: 3,
};

/** A 10 m × 8 m gable house facing south, as its template places it. */
export const house = () => fill(emptyDraft(), "gable");

/** A core that keeps each layout change and answers it saved, with a cold-voltage warning. */
export function testCore(): Transport & { readonly puts: unknown[] } {
  const puts: unknown[] = [];

  return {
    base: "http://core.test/",
    puts,
    fetch: async (request) => {
      // The live stream stays open and silent.
      if (request.method === "GET") return Promise.withResolvers<Response>().promise;

      if (request.url.endsWith("/api/v1/car-bodies")) {
        return Response.json({ id: "ab".repeat(32) }, { status: 201 });
      }

      const change: unknown = await request.json();

      puts.push(change);

      return Response.json({
        appliesFrom: "2026-10-31T23:00:00Z",
        strings: [
          {
            id: 5,
            name: "String 1",
            moduleType: 7,
            device: 1,
            input: 1,
            modules: 1,
            optimized: 0,
            tilt: 35,
            azimuth: 0,
            loss: 2,
          },
        ],
        warnings: [{ string: 5, openCircuitVoltage: 807.741, maxInputVoltage: 800 }],
      });
    },
  };
}

export const DEVICES = [
  { id: 1, name: "Deye", profile: "deye-sg05lp3", connection: 1, unit: 1 },
  { id: 2, name: "Speicher", profile: "pylontech", connection: 1, unit: 2 },
  { id: 3, name: "Wallbox", profile: "evcc", connection: 2, unit: 1 },
];

/** The inspector beside the canvas. */
export const inspector = () => page.getByRole("complementary", { name: "Szene bearbeiten" });

/** A row's name starts with its label; its value or summary follows. */
const starts = (label: string): RegExp =>
  new RegExp(`^${label.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)}`, "u");

/** Opens the inspector's rows, or its back buttons, one after another: the header's comes first. */
export async function drill(...rows: readonly string[]): Promise<void> {
  for (const name of rows) {
    // oxlint-disable-next-line no-await-in-loop -- each row is on the level the last click opened.
    await inspector()
      .getByRole("button", { name: starts(name) })
      .first()
      .click();
  }
}

/** At a laptop's size, with every inspector level landing at once: the tests read what it shows,
 * not how it slides. */
export async function desk(): Promise<void> {
  await page.viewport(1280, 900);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
}

export async function undesk(): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
}

/** Where a point lands on the builder's canvas, seen from `kept` or else its first view: the
 * isometric preset. */
function onCanvas(
  start: Draft["scene"],
  kept?: View,
): (at: readonly [number, number, number]) => [number, number] {
  const canvas = page.getByLabelText("3D-Szene des Hauses").element().getBoundingClientRect();
  const view = kept ?? presetView("isometric", pv.geometry(start), canvas.width / canvas.height);

  return onView(view, canvas);
}

/** A phone held upright, its inspector levels landing at once. */
export async function phone(): Promise<void> {
  await page.viewport(390, 844);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
}

/** The module type's size, by its id, as the crate lays cells out. */
export const SIZES = { [MODULE.id]: { width: MODULE.width, height: MODULE.height } };

/** Where the point `across` and `up` the face of grid `grid` of `start` lands on the page, seen
 * from `kept` or else its first view. */
export function faceOnPage(
  start: Draft["scene"],
  grid: number,
  kept?: View,
): (across: number, up: number) => [number, number] {
  const onPage = onCanvas(start, kept);
  const at = start.grids?.[grid];

  const roof = pv
    .modules(start, SIZES)
    .roofs.find((r) => r.block === at?.block && r.face === at.face);

  if (roof === undefined) throw new Error(`no face under grid ${String(grid)}`);

  const { origin, across: right, up: rise } = roof;

  return (across, up) => {
    const along = (i: 0 | 1 | 2): number => origin[i] + across * right[i] + up * rise[i];

    // East, north, up to three.js's x, y up, z south.
    return onPage([along(0), along(2), 0 - along(1)]);
  };
}

/** The scene with grid `grid` filled, as "Fläche füllen" fills it. */
export function filledFace(scene: Draft["scene"], grid: number): Draft["scene"] {
  return fillGrid(scene, grid, pv.fillFace({ scene, sizes: SIZES, grid }));
}
