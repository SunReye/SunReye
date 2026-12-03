// One canvas of the editor in the browser (#908, #927): its renderer drawing what the editor
// shows through the canvas's camera, the canvas's pointers and size told to the editor, a
// flight's frames played while one flies, and a held finger's long press waited for.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM and three.js, driven in place. */
import type { Sight } from "../maps/sight.ts";
import type { Zones } from "./camera.ts";
import type { Editor } from "./editor.ts";
import { watchPointers } from "./pointers.ts";
import type { Renderer } from "./renderer.ts";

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
export interface Drawing {
  readonly zones: Zones;
  /** Told the canvas each press is on: its menu and box show over it. */
  readonly pressed: (name: string) => void;
  readonly mapped: (filter: string) => boolean;
  readonly sight: Sight;
}

/** Draws `canvas`, the host's `name`, and tells `editor` its pointers and size. */
export function drawn(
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
