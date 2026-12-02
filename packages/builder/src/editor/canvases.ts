// The editor's canvases in the browser (#908, #927): one controller on an engine of its own, a
// renderer per canvas drawing each answer, each canvas's pointers, size and camera told to it, the
// views kept in the browser, a flight's frames played while one flies, and a held finger's long
// press waited for.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { openEngine } from "@sunreye/scene";
import { forget, read, write } from "../kept.ts";
import { Sight } from "../maps/sight.ts";
import { motion } from "../motion/tier.svelte.ts";
import type { Zones } from "./camera.ts";
import { Editor, type Look, type Opening, type Timed } from "./editor.ts";
import { changeOf, observed, type Observe } from "./observed.ts";
import { watchPointers } from "./pointers.ts";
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
    readonly zones: Zones;
    /** Told the canvas each press is on: its menu and box show over it. */
    readonly pressed: (name: string) => void;
  };

/** Draws `canvas`, the host's `name`, as `editor` shows it and tells `editor` its size; the answer
 * stops it and frees the renderer. */
export function shown(
  editor: Editor,
  renderer: Renderer,
  canvas: HTMLCanvasElement,
  zones: Zones,
  mapped: (filter: string) => boolean = () => false,
): () => void {
  const name = canvas.dataset["camera"] ?? "main";

  const sized = new ResizeObserver(() => {
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };

    editor.canvas({ ...size, zones }, name);
    renderer.resize(size);
  });

  const unsubscribe = editor.subscribe((next) => {
    renderer.look({ ...next, ...next.cameras[name], mapped: mapped(next.filter) });
  });

  sized.observe(canvas);
  renderer.look({
    ...editor.view,
    ...editor.view.cameras[name],
    mapped: mapped(editor.view.filter),
  });

  return () => {
    sized.disconnect();
    unsubscribe();
    renderer.dispose();
  };
}

/** What a canvas is drawn with beside its renderer: the zones and what a press tells, whether the
 * filter in force shows the irradiance maps, and where the pointer over it is told. */
interface Drawing extends Pick<Hosted, "zones" | "pressed"> {
  readonly mapped: (filter: string) => boolean;
  readonly sight: Sight;
}

/** Draws `canvas`, the host's `name`, and tells `editor` its pointers and size. */
function drawn(
  editor: Editor,
  renderer: Renderer,
  canvas: HTMLCanvasElement,
  { zones, pressed, mapped, sight }: Drawing,
) {
  const unwatch = watchPointers(
    canvas,
    editor,
    canvas.dataset["camera"] ?? "main",
    pressed,
    (ray) => {
      sight.read(ray);
    },
  );

  const unshow = shown(editor, renderer, canvas, zones, mapped);

  return () => {
    unwatch();
    unshow();
  };
}

/** Milliseconds between the ticks that wait for a held finger to be a long press. */
const HOLD_POLL = 50;

/** Plays a flight's frames while one flies, a frame at a time, and ticks while a finger is held
 * for a long press, unless nothing here opens on one (`holds` false). The answer stops it. */
export function flown(editor: Editor, holds = true): () => void {
  let asked: number | undefined;
  let waiting: ReturnType<typeof setTimeout> | undefined;

  /** One tick for the held finger; another while it is still held. */
  const held = () => {
    waiting = undefined;
    editor.tick();

    if (editor.view.holding) waiting = setTimeout(held, HOLD_POLL);
  };

  const unsubscribe = editor.subscribe(({ flying, holding, time }) => {
    // A flight, and the time slider played, move on a frame at a time.
    if (flying || time?.playing !== undefined)
      asked ??= requestAnimationFrame(() => {
        asked = undefined;
        editor.tick();
      });

    if (holds && holding) waiting ??= setTimeout(held, HOLD_POLL);
  });

  return () => {
    if (asked !== undefined) cancelAnimationFrame(asked);

    clearTimeout(waiting);
    unsubscribe();
  };
}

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
  readonly stop: () => void;
}

/** The editor on the `canvases`, each marked with its name in `data-camera`. */
export function mounted(
  canvases: readonly HTMLCanvasElement[],
  { wasm, canvases: layout, kept, draft, zones, pressed, ...opening }: Hosted,
): Mounted {
  const drawing = canvases.map((canvas) => ({ canvas, renderer: new Renderer(canvas) }));
  const sight = new Sight();
  const mapped = showsMaps(opening.filters);

  /** Taken off its canvases: nothing waits on the page for it. */
  let stopped = false;

  const engine = observed(
    openEngine(wasm),
    shownOn(
      drawing.map(({ renderer }) => renderer),
      sight,
    ),
  );

  const editor = new Editor({
    ...opening,
    engine,
    clock: { now: () => Date.now(), idle: idler(() => !stopped) },
    motion: () => motion.tier,
    ...browserKept(draft, kept),
    canvases: layout,
  });

  // The maps come from the results the editor runs, once it has them.
  if (editor.results !== undefined) sight.follow(editor.results);

  const stops = drawnOn(editor, drawing, { zones, pressed, mapped, sight });

  return {
    editor,
    aerial: fannedAerial(drawing.map(({ renderer }) => renderer)),
    sight,
    sun: new SunPaths(engine, { place: opening.place, zone: opening.zone, now: () => Date.now() }),
    stop: () => {
      stopped = true;
      sight.dispose();

      for (const stop of stops) stop();

      editor.results?.end();
    },
  };
}
