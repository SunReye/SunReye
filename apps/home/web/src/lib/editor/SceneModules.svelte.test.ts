// A stored scene's racked and railing modules shown read-only (#993, ADR 35 *Live dashboard*): the
// dashboard's renderer draws a rack field's modules and a railing row's as it does a face's, each
// an instance of the one module draw. Nothing here judges a pixel.
import "../../app.css";
import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import { SceneView } from "@sunreye/builder";
import { fetchWasm } from "@sunreye/builder/editor";
import { openEngine, type Operation } from "@sunreye/scene";
import { settle } from "../motion/clock.harness.ts";
import { watched } from "./canvas.harness.ts";
import { DATASHEET, TYPED } from "./modules.harness.ts";

const wasm = await fetchWasm();

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/** The document `operations` make, as the core stores it. */
function stored(operations: readonly Operation[]): string {
  const engine = openEngine(wasm);

  for (const operation of operations) engine.apply(operation);

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** The module instances a frame draws of `document`, once its view is on screen. */
async function instancesOf(document: string): Promise<number> {
  const drawn = watched();
  const instanced = vi.spyOn(WebGL2RenderingContext.prototype, "drawElementsInstanced");
  const onready = vi.fn<() => void>();

  const shown = await render(SceneView, {
    wasm,
    document,
    label: "Das Haus",
    kept: "sunreye.test.view",
    onready,
  });

  await settle(() => onready.mock.calls.length > 0);

  const { frames } = drawn();
  let total = 0;

  for (const call of instanced.mock.calls) total += call[4];

  await shown.unmount();

  return total / frames;
}

/** A Flachdach and a module type. */
const FLAT: readonly Operation[] = [
  {
    op: "placeRoof",
    roof: "flachdach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  },
  TYPED,
];

/** A gabled house with a balcony on its south wall, 13, and a module type narrow enough for its
 * railing. */
const GABLED: readonly Operation[] = [
  {
    op: "placeRoof",
    roof: "satteldach",
    corner: [-5, -4],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 6,
  },
  { op: "add", object: { kind: "balcony" }, place: { part: 2, edge: 8, offset: 2 } },
  { op: "addType", type: { kind: "module", ...DATASHEET, width: 0.4, height: 0.8 } },
];

test("the dashboard's scene draws a rack field's modules", async () => {
  const bare = await instancesOf(stored(FLAT));

  const racked = await instancesOf(
    stored([
      ...FLAT,
      { op: "add", object: { kind: "rackField" }, place: { part: 2, face: 11, centre: [5, 4] } },
    ]),
  );

  expect(racked).toBeGreaterThan(bare);
});

test("the dashboard's scene draws a railing row's modules", async () => {
  const bare = await instancesOf(stored(GABLED));

  const railed = await instancesOf(
    stored([...GABLED, { op: "fillFace", face: 13, side: "front" }]),
  );

  expect(railed).toBeGreaterThan(bare);
});
