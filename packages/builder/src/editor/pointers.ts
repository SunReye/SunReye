// The editor canvas's pointers (#908): each of the browser's pointer events told to the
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

/** Tells `editor` the pointers on `canvas`; the answer stops it. */
export function watchPointers(canvas: HTMLCanvasElement, editor: Editor): () => void {
  const stop = new AbortController();

  for (const [type, phase] of PHASES)
    canvas.addEventListener(
      type,
      (event) => {
        const { left, top, width, height } = canvas.getBoundingClientRect();

        // A drag that leaves the canvas stays this canvas's.
        if (phase === "down") canvas.setPointerCapture(event.pointerId);

        editor.pointer({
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
          ray: rayThrough(editor.view.camera, { width, height }, [
            event.clientX - left,
            event.clientY - top,
          ]),
        });
      },
      { signal: stop.signal },
    );

  // The right button opens the editor's menu, not the browser's.
  canvas.addEventListener(
    "contextmenu",
    (event) => {
      event.preventDefault();
    },
    { signal: stop.signal },
  );

  return () => {
    stop.abort();
  };
}
