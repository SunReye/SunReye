// One canvas of the editor in the browser (#908, #927): its renderer drawing what the editor
// shows through the canvas's camera, and the canvas's pointers and size told to the editor.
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
