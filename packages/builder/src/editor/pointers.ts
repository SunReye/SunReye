// The editor canvas's pointers (#908): each of the browser's pointer and wheel events told to the
// controller in scene coordinates, as a ray from the camera it last published through the
// pointer. The controller decides what a press does; nothing is decided here.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the DOM, listened to in place. */
import { rayThrough } from "./camera.ts";
import type { Editor, PointerInput } from "./editor.ts";

const PHASES = [
  ["pointerdown", "down"],
  ["pointermove", "move"],
  ["pointerup", "up"],
  ["pointercancel", "cancel"],
  // Gone off the canvas: taken away, as far as hovering goes.
  ["pointerleave", "cancel"],
] as const;

const kindOf = (type: string): PointerInput["kind"] =>
  type === "touch" || type === "pen" ? type : "mouse";

/** Pixels a wheel's line and page scroll, as `deltaMode` names them. */
const WHEEL_UNITS = [1, 16, 800] as const;

/** What a pointer event tells the controller: where it is, as `ray`, on canvas `name`. */
function pointerOf(
  event: PointerEvent,
  phase: PointerInput["phase"],
  ray: PointerInput["ray"],
  name: string,
): PointerInput {
  return {
    phase,
    id: event.pointerId,
    kind: kindOf(event.pointerType),
    button: event.button,
    modifiers: {
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey,
    },
    ray,
    canvas: name,
  };
}

/** Tells `editor` the pointers and the wheel on `canvas`, the host's canvas `name`, and the host
 * each press on it; the answer stops it. */
export function watchPointers(
  canvas: HTMLCanvasElement,
  editor: Editor,
  name: string,
  pressed: (name: string) => void,
  aimed: (ray?: PointerInput["ray"]) => void = () => {},
): () => void {
  const stop = new AbortController();

  /** The ray from the camera this canvas last showed through `event`'s place on it. */
  function rayOf(event: MouseEvent): PointerInput["ray"] {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const camera = editor.view.cameras[name]?.camera ?? editor.view.camera;

    return rayThrough(camera, { width, height }, [event.clientX - left, event.clientY - top]);
  }

  for (const [type, phase] of PHASES)
    canvas.addEventListener(
      type,
      (event) => {
        // A drag that leaves the canvas stays this canvas's.
        if (phase === "down") {
          canvas.setPointerCapture(event.pointerId);
          pressed(name);
        }

        // What the pointer is over, for the irradiance maps' legend: a finger's last place stays.
        if (phase === "move" || phase === "down") aimed(rayOf(event));
        else if (phase === "cancel") aimed();

        editor.pointer(pointerOf(event, phase, rayOf(event), name));
      },
      { signal: stop.signal },
    );

  wheelAndMenu(canvas, editor, name, rayOf, stop.signal);

  return () => {
    stop.abort();
  };
}

/** The wheel and a trackpad's pinch zoom the camera, not the page; the right button opens the
 * editor's menu, not the browser's. */
function wheelAndMenu(
  canvas: HTMLCanvasElement,
  editor: Editor,
  name: string,
  rayOf: (event: MouseEvent) => PointerInput["ray"],
  signal: AbortSignal,
): void {
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      editor.wheel({
        ray: rayOf(event),
        delta: event.deltaY * (WHEEL_UNITS[event.deltaMode] ?? 1),
        canvas: name,
      });
    },
    { signal, passive: false },
  );
  canvas.addEventListener(
    "contextmenu",
    (event) => {
      event.preventDefault();
    },
    { signal },
  );
}
