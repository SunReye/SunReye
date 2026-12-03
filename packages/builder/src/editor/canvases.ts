// The editor's canvases in the browser (#908, #927): one controller on an engine of its own, a
// renderer per canvas drawing each answer (`canvas-drawn.ts`), the views kept in the browser, a
// flight's frames played while one flies (`canvas-drawn.ts`), and each scene a
// Save kept baked on the first canvas's GPU (ADR 35 *Occlusion bake*).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { openEngine } from "@sunreye/scene";
import { forget, read, write } from "../kept.ts";
import { Sight } from "../maps/sight.ts";
import { motion } from "../motion/tier.svelte.ts";
import { Editor, type Look, type Opening, type Timed } from "./editor.ts";
import { changeOf, observed, type Observe } from "./observed.ts";
import { bakedOn } from "./bake-after-save.ts";
import { drawn, flown, type Drawing } from "./canvas-drawn.ts";
import { fannedAerial, Renderer, type Aerials } from "./renderer.ts";
import { SunPaths } from "./sun-path.ts";

export type Hosted = Pick<
  Opening,
  | "store"
  | "filters"
  | "levels"
  | "document"
  | "library"
  | "optimizers"
  | "microInverters"
  | "devices"
  | "plant"
  | "results"
  | "sheeted"
> &
  Timed & {
    /** The engine's WASM artifact, instantiated. */
    readonly wasm: WebAssembly.Exports;
    /** The canvases by name and the camera each opens on. */
    readonly canvases: Readonly<Record<string, Look>>;
    /** Where the browser keeps the views. */
    readonly kept: string;
    /** Where the browser mirrors the draft. */
    readonly draft: string;
    readonly zones: Drawing["zones"];
    readonly pressed: Drawing["pressed"];
  };

/** Runs `then` once the page is idle, where the browser cannot tell after the frames due, while
 * `live` holds: an editor taken off its canvases writes no draft after. */
function idler(live: () => boolean): (then: () => void) => void {
  return (then) => {
    const run = () => {
      if (live()) then();
    };

    if ("requestIdleCallback" in globalThis) requestIdleCallback(run);
    else setTimeout(run, 100);
  };
}

/** Tells each of the `renderers` what an engine call changed, and `sight` first, so a roof face
 * it changed has lost its map before the face is drawn again. A drag's answers (begin, preview)
 * are told as such until it is committed or cancelled: no refining burst between them. */
function shownOn(renderers: readonly Renderer[], sight: Sight): Observe {
  return (call) => {
    const change = changeOf(call);
    const dragging = call.name === "begin" || call.name === "preview";

    if (change === undefined) return;

    sight.changed(change);

    for (const renderer of renderers) renderer.show(change, dragging);
  };
}

/** Whether a filter, by its name, shows the irradiance maps: the host's say. */
export function showsMaps(filters: Opening["filters"]): (name: string | undefined) => boolean {
  return (name) => filters.some((filter) => filter.name === name && filter.map === true);
}

/** Has each of the `renderers` draw the maps `sight` holds now, and each as it changes; the answer
 * stops it. */
function mapsDrawn(renderers: readonly Renderer[], sight: Sight): () => void {
  const draw = () => {
    for (const renderer of renderers) renderer.maps(sight.state);
  };

  draw();

  return sight.listen(draw);
}

/** What the editor keeps in the browser: its draft, and the views. */
function browserKept(draft: string, kept: string): Pick<Opening, "drafts" | "views"> {
  return {
    drafts: {
      read: () => read(draft),
      write: (text) => {
        write(draft, text);
      },
      drop: () => {
        forget(draft);
      },
    },
    views: {
      read: () => read(kept),
      write: (text) => {
        write(kept, text);
      },
    },
  };
}

/** Draws every canvas of `drawing` as `editor` shows it, plays its flights, and has the maps drawn
 * on each as `how.sight` has them; the answers stop each. */
function drawnOn(
  editor: Editor,
  drawing: readonly { readonly canvas: HTMLCanvasElement; readonly renderer: Renderer }[],
  how: Drawing,
): (() => void)[] {
  return [
    ...drawing.map(({ canvas, renderer }) => drawn(editor, renderer, canvas, how)),
    flown(editor),
    mapsDrawn(
      drawing.map(({ renderer }) => renderer),
      how.sight,
    ),
  ];
}

/** An editor on its canvases, and how to take it off them. */
export interface Mounted {
  /** The aerial image on every canvas's floor. */
  readonly aerial: Aerials;
  readonly editor: Editor;
  /** The irradiance maps as the canvases draw them, and the sample under the pointer. */
  readonly sight: Sight;
  /** The sun's paths over the plant and the silhouette from a picked place (ADR 37). */
  readonly sun: SunPaths;
  /** The interactive scene bake prompt after Save (ADR 35 *Who bakes*, #1052). */
  readonly bake: ReturnType<typeof bakedOn>;
  readonly stop: () => void;
}

/** The editor on the `canvases`, each marked with its name in `data-camera`. */
export function mounted(
  canvases: readonly HTMLCanvasElement[],
  { wasm, canvases: layout, kept, draft, zones, pressed, ...opening }: Hosted,
): Mounted {
  const drawing = canvases.map((canvas) => ({ canvas, renderer: new Renderer(canvas) }));
  const renderers = drawing.map(({ renderer }) => renderer);
  const sight = new Sight();
  let stopped = false;
  const engine = observed(openEngine(wasm), shownOn(renderers, sight));
  const baking = bakedOn(renderers[0], engine, opening.store.bakes);

  const editor = new Editor({
    ...opening,
    engine,
    clock: { now: () => Date.now(), idle: idler(() => !stopped) },
    motion: () => motion.tier,
    ...browserKept(draft, kept),
    canvases: layout,
    bake: baking === undefined ? undefined : (key) => void baking.offer(key),
  });

  if (editor.results !== undefined) sight.follow(editor.results);

  const stops = drawnOn(editor, drawing, {
    zones,
    pressed,
    mapped: showsMaps(opening.filters),
    sight,
  });

  const stop = () => {
    stopped = true;
    baking?.stop();
    sight.dispose();
    editor.results?.end();

    for (const end of stops) end();
  };

  return {
    editor,
    aerial: fannedAerial(renderers),
    sight,
    sun: new SunPaths(engine, { place: opening.place, zone: opening.zone, now: () => Date.now() }),
    bake: baking,
    stop,
  };
}
