// A stored scene shown read-only (#931): the editor's controller on an engine of its own, with a
// filter that picks nothing and Select alone, so a drag only turns the camera and nothing edits;
// the editor's renderer draws it. A host that locks the camera keeps the pointers from it. The
// connected cars park on their places once the host asks (#951).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { bakeKeyOf, openEngine, type Engine, type FlowLine, type Id } from "@sunreye/scene";
import { read, write } from "../kept.ts";
import { motion } from "../motion/tier.svelte.ts";
import { ShownBake } from "./baked.ts";
import { flown, shown } from "./canvas-drawn.ts";
import { Editor } from "./editor.ts";
import { changeOf, observed } from "./observed.ts";
import { watchPointers } from "./pointers.ts";
import { Renderer, type Flowing } from "./renderer.ts";
import { hosting, type Hosting } from "./scene-hosting.ts";

/** Why a scene is not drawn: "webgl2" when this browser has none. */
export type SceneFailure = "webgl2" | "failed";

export interface Viewed {
  /** The engine's WASM artifact, instantiated. */
  readonly wasm: WebAssembly.Exports;
  /** The stored document. */
  readonly document: string;
  /** Where the browser keeps the view. */
  readonly kept: string;
  /** The plant's devices by id: an equipment object of another is not drawn. None knows every
   * device, as where they could not be read. */
  readonly plant?: ReadonlySet<number> | undefined;
  /** Reads the scene's occlusion bake (ADR 35); none draws live occlusion. */
  readonly bake?: BakeReader | undefined;
  /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
  readonly bodyBake?: BakeReader | undefined;
}

/** An uploaded car body's bytes by id; none where it cannot be read. */
export type BodyReader = (id: string) => Promise<ArrayBuffer | undefined>;

/** A stored occlusion bake's bytes by the scene's bake key; none where there is none. */
export type BakeReader = (key: string) => Promise<ArrayBuffer | undefined>;

export interface Viewing extends Hosting {
  /** Keeps the pointers from the camera, or gives them back. */
  readonly lock: (locked: boolean) => void;
  /** The scene's flow lines (ADR 34), which the host maps to its devices' live power. */
  readonly lines: () => readonly FlowLine[];
  /** Each flow line's live state by what it runs from (#985); `still`: nothing travels. */
  readonly flow: (states: ReadonlyMap<number, Flowing>, still: boolean) => void;
  readonly stop: () => void;
}

const NO_ZONES = { top: 0, right: 0, bottom: 0, left: 0 } as const;

/** A controller that only looks: on an engine of its own holding `document`, which `renderer`
 * draws. One the engine does not read throws. */
function looking(renderer: Renderer, { wasm, document, kept, plant }: Viewed): [Editor, Engine] {
  const engine = observed(openEngine(wasm), (call) => {
    const change = changeOf(call);

    if (change !== undefined) renderer.show(change);
  });

  const editor = new Editor({
    engine,
    document,
    clock: { now: () => Date.now(), idle: () => {} },
    // Nothing saves: no surface of the editor is shown.
    store: { save: () => Promise.resolve({}) },
    filters: [{ name: "view", pickable: [], modes: ["select"] }],
    // Only whether a device is the plant's is read here: nothing lists or offers them.
    plant: plant && [...plant].map((id) => ({ id, name: "", kinds: [] })),
    views: {
      read: () => read(kept),
      write: (text) => {
        write(kept, text);
      },
    },
  });

  return [editor, engine];
}

/** The scene of `stored`'s document on `canvas`, its camera locked until `lock(false)`; why not,
 * where the browser cannot draw it or the engine does not read the document. */
export function viewed(canvas: HTMLCanvasElement, stored: Viewed): Viewing | SceneFailure {
  let renderer: Renderer;

  try {
    renderer = new Renderer(canvas, motion);
  } catch {
    return "webgl2";
  }

  let editor: Editor;
  let engine: Engine;

  try {
    [editor, engine] = looking(renderer, stored);
  } catch {
    renderer.dispose();

    return "failed";
  }

  const bake = new ShownBake(renderer);

  // A bake that cannot be read leaves live occlusion: nothing to tell.
  if (stored.bake !== undefined) shownBake(bake, engine, stored.bake).catch(() => null);

  // No menu opens here, so a finger held is never a long press: a slow drag still turns the camera.
  const stops = [shown(editor, renderer, canvas, NO_ZONES), flown(editor, false)];
  let unwatch: (() => void) | undefined;
  const hiding = hidingGone(engine.lines(), stored.plant);

  return {
    ...hosting(renderer, { editor, engine, canvas, bodyBake: stored.bodyBake }, stored.plant),
    lines: () => engine.lines(),
    flow: (states, still) => {
      renderer.flow(hiding(states), still);
    },
    lock: (locked) => {
      unwatch?.();
      unwatch = locked ? undefined : watchPointers(canvas, editor, "main", () => {});
    },
    stop: () => {
      bake.stop();
      unwatch?.();

      for (const stop of stops) stop();
    },
  };
}

/** Draws the bake `reader` has for the scene `engine` holds; where it has none, or one of another
 * atlas, or bytes that are no bake, live occlusion draws as before. */
export async function shownBake(
  bake: ShownBake,
  engine: Readonly<Engine>,
  reader: BakeReader,
): Promise<void> {
  const key = bakeKeyOf(engine);
  const png = key === undefined ? undefined : await reader(key);

  if (png !== undefined) await bake.show(png);
}

const HIDDEN: Flowing = { colour: "", way: "hidden", width: 0, opacity: 0, dur: 1 };

/** What hides, in the states a host hands, the lines of `lines` whose device `plant` lacks,
 * whatever it hands for them; none without a plant, which knows every device. The document is
 * read once, so its lines stand. */
function hidingGone(
  lines: readonly FlowLine[],
  plant: ReadonlySet<number> | undefined,
): (states: ReadonlyMap<Id, Flowing>) => ReadonlyMap<Id, Flowing> {
  const gone = lines.flatMap(({ from, device }) =>
    plant !== undefined && device !== undefined && !plant.has(device) ? [from] : [],
  );

  return (states) => {
    const handed = new Map(states);

    for (const from of gone) handed.set(from, HIDDEN);

    return handed;
  };
}
