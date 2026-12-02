// The editor's canvases in the browser (#908, #927): one controller on an engine of its own, a
// renderer per canvas drawing each answer, each canvas's pointers, size and camera told to it, the
// views kept in the browser, a flight's frames played while one flies, and a held finger's long
// press waited for.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import { openEngine } from "@sunreye/scene";
import { forget, read, write } from "../kept.ts";
import type { Zones } from "./camera.ts";
import { Editor, type Look, type Opening } from "./editor.ts";
import { changeOf, observed, type Observe } from "./observed.ts";
import { watchPointers } from "./pointers.ts";
import { Renderer } from "./renderer.ts";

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
> & {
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
): () => void {
  const name = canvas.dataset["camera"] ?? "main";

  const sized = new ResizeObserver(() => {
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };

    editor.canvas({ ...size, zones }, name);
    renderer.resize(size);
  });

  const unsubscribe = editor.subscribe((next) => {
    renderer.look({ ...next, ...next.cameras[name] });
  });

  sized.observe(canvas);
  renderer.look({ ...editor.view, ...editor.view.cameras[name] });

  return () => {
    sized.disconnect();
    unsubscribe();
    renderer.dispose();
  };
}

/** What a canvas is drawn with beside its renderer. */
type Drawing = Pick<Hosted, "zones" | "pressed">;

/** Draws `canvas`, the host's `name`, and tells `editor` its pointers and size. */
function drawn(
  editor: Editor,
  renderer: Renderer,
  canvas: HTMLCanvasElement,
  { zones, pressed }: Drawing,
) {
  const unwatch = watchPointers(canvas, editor, canvas.dataset["camera"] ?? "main", pressed);
  const unshow = shown(editor, renderer, canvas, zones);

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

  const unsubscribe = editor.subscribe(({ flying, holding }) => {
    if (flying)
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

/** Tells each of the `renderers` what an engine call changed. A drag's answers (begin, preview)
 * are told as such until it is committed or cancelled: no refining burst between them. */
function shownOn(renderers: readonly Renderer[]): Observe {
  return (call) => {
    const change = changeOf(call);
    const dragging = call.name === "begin" || call.name === "preview";

    if (change !== undefined) for (const renderer of renderers) renderer.show(change, dragging);
  };
}

/** An editor on its canvases, and how to take it off them. */
export interface Mounted {
  readonly editor: Editor;
  readonly stop: () => void;
}

/** The editor on the `canvases`, each marked with its name in `data-camera`. */
export function mounted(
  canvases: readonly HTMLCanvasElement[],
  { wasm, canvases: layout, kept, draft, zones, pressed, ...opening }: Hosted,
): Mounted {
  const drawing = canvases.map((canvas) => ({ canvas, renderer: new Renderer(canvas) }));
  /** Taken off its canvases: nothing waits on the page for it. */
  let stopped = false;

  const engine = observed(openEngine(wasm), shownOn(drawing.map(({ renderer }) => renderer)));

  const editor = new Editor({
    ...opening,
    engine,
    clock: { now: () => Date.now(), idle: idler(() => !stopped) },
    drafts: {
      read: () => read(draft),
      write: (text) => {
        write(draft, text);
      },
      drop: () => {
        forget(draft);
      },
    },
    canvases: layout,
    views: {
      read: () => read(kept),
      write: (text) => {
        write(kept, text);
      },
    },
  });

  const stops = [
    ...drawing.map(({ canvas, renderer }) => drawn(editor, renderer, canvas, { zones, pressed })),
    flown(editor),
  ];

  return {
    editor,
    stop: () => {
      stopped = true;

      for (const stop of stops) stop();

      editor.results?.end();
    },
  };
}
