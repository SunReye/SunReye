// A stored scene shown read-only (#931): the editor's controller on an engine of its own, with a
// filter that picks nothing and Select alone, so a drag only turns the camera and nothing edits;
// the editor's renderer draws it. A host that locks the camera keeps the pointers from it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { openEngine } from "@sunreye/scene";
import { read, write } from "../kept.ts";
import { flown, shown } from "./canvases.ts";
import { Editor } from "./editor.ts";
import { changeOf, observed } from "./observed.ts";
import { watchPointers } from "./pointers.ts";
import { Renderer } from "./renderer.ts";

/** Why a scene is not drawn: "webgl2" when this browser has none. */
export type SceneFailure = "webgl2" | "failed";

export interface Viewed {
  /** The engine's WASM artifact, instantiated. */
  readonly wasm: WebAssembly.Exports;
  /** The stored document. */
  readonly document: string;
  /** Where the browser keeps the view. */
  readonly kept: string;
}

export interface Viewing {
  /** Keeps the pointers from the camera, or gives them back. */
  readonly lock: (locked: boolean) => void;
  readonly stop: () => void;
}

const NO_ZONES = { top: 0, right: 0, bottom: 0, left: 0 } as const;

/** A controller that only looks: on an engine of its own holding `document`, which `renderer`
 * draws. One the engine does not read throws. */
function looking(renderer: Renderer, { wasm, document, kept }: Viewed): Editor {
  const engine = observed(openEngine(wasm), (call) => {
    const change = changeOf(call);

    if (change !== undefined) renderer.show(change);
  });

  return new Editor({
    engine,
    document,
    clock: { now: () => Date.now(), idle: () => {} },
    // Nothing saves: no surface of the editor is shown.
    store: { save: () => Promise.resolve({}) },
    filters: [{ name: "view", pickable: [], modes: ["select"] }],
    views: {
      read: () => read(kept),
      write: (text) => {
        write(kept, text);
      },
    },
  });
}

/** The scene of `stored`'s document on `canvas`, its camera locked until `lock(false)`; why not,
 * where the browser cannot draw it or the engine does not read the document. */
export function viewed(canvas: HTMLCanvasElement, stored: Viewed): Viewing | SceneFailure {
  let renderer: Renderer;

  try {
    renderer = new Renderer(canvas, "shown");
  } catch {
    return "webgl2";
  }

  let editor: Editor;

  try {
    editor = looking(renderer, stored);
  } catch {
    renderer.dispose();

    return "failed";
  }

  // No menu opens here, so a finger held is never a long press: a slow drag still turns the camera.
  const stops = [shown(editor, renderer, canvas, NO_ZONES), flown(editor, false)];
  let unwatch: (() => void) | undefined;

  return {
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
