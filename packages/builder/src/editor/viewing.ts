// A stored scene shown read-only (#931): the editor's controller on an engine of its own, with a
// filter that picks nothing and Select alone, so a drag only turns the camera and nothing edits;
// the editor's renderer draws it. A host that locks the camera keeps the pointers from it. The
// connected cars park on their places once the host asks (#951).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { openEngine, type Engine, type FlowLine } from "@sunreye/scene";
import { read, write } from "../kept.ts";
import { motion } from "../motion/tier.svelte.ts";
import { loadCar } from "./bodies.ts";
import carUrl from "./car.glb?url";
import { flown, shown } from "./canvases.ts";
import { Editor } from "./editor.ts";
import { changeOf, observed } from "./observed.ts";
import { watchPointers } from "./pointers.ts";
import { Renderer, type Flowing } from "./renderer.ts";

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
}

/** An uploaded car body's bytes by id; none where it cannot be read. */
export type BodyReader = (id: string) => Promise<ArrayBuffer | undefined>;

export interface Viewing {
  /** Keeps the pointers from the camera, or gives them back. */
  readonly lock: (locked: boolean) => void;
  /** Parks a car on each car place whose loadpoint device is `connected`, in its uploaded body
   * where `body` reads it. */
  readonly park: (connected: ReadonlySet<number>, body: BodyReader | undefined) => void;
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

  // No menu opens here, so a finger held is never a long press: a slow drag still turns the camera.
  const stops = [shown(editor, renderer, canvas, NO_ZONES), flown(editor, false)];
  let unwatch: (() => void) | undefined;

  return {
    park: (connected, body) => {
      renderer.park(connected, {
        template: () => loadCar(carUrl),
        body,
        still: () => motion.still,
      });
    },
    lines: () => engine.lines(),
    flow: (states, still) => {
      renderer.flow(states, still);
    },
    lock: (locked) => {
      unwatch?.();
      unwatch = locked ? undefined : watchPointers(canvas, editor, "main", () => {});
    },
    stop: () => {
      unwatch?.();

      for (const stop of stops) stop();
    },
  };
}
