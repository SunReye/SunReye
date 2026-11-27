// Rectangle (ADR 31): a drawing tool. Two clicks on the ground, each a corner, draw a building as
// one undo step; the mode owns its drag, so none orbits. Nothing is held in the engine between
// the clicks: the first corner is the mode's until the second, Esc or another mode.
import { onGround } from "./camera.ts";
import { NOTHING, type Desk, type Pointed, type Shown, type Tool } from "./tool.ts";

/** The walls' top a rectangle is drawn with, in metres: Resize's eave-height handle pulls it
 * from there. */
const EAVE_HEIGHT = 3;

export function rectangle(): Tool {
  /** The pointer that went down. */
  let held: number | undefined;
  let shown: Shown = NOTHING;

  /** A release at `place`: the first corner, or the second, which draws. */
  function corner(place: readonly [number, number], { edit }: Desk): void {
    const from = shown.rectangle?.from;

    if (from === undefined) {
      shown = { rectangle: { from: place, to: place } };
    } else if (edit({ op: "drawRectangle", corners: [from, place], eaveHeight: EAVE_HEIGHT })) {
      shown = NOTHING;
    }
  }

  function pointer({ phase, id, button, ray }: Pointed, desk: Desk): void {
    const place = onGround(ray);

    if (phase === "down") {
      if (button === 0) held = id;
    } else if (phase === "move") {
      if (shown.rectangle !== undefined && place !== undefined) {
        shown = { rectangle: { ...shown.rectangle, to: place } };
      }
    } else if (held === id) {
      held = undefined;

      if (phase === "up" && place !== undefined) corner(place, desk);
    }
  }

  return {
    pointer,
    escape: () => {
      const drawing = shown !== NOTHING;

      shown = NOTHING;

      return drawing;
    },
    get shown() {
      return shown;
    },
  };
}
