// Select (ADR 31): the default mode. It only selects, and its drags navigate (ADR 32): a click
// selects what it is on, Shift or Ctrl adds or takes out, a Shift-drag draws a box, and any other
// drag orbits the 3D camera without reaching the engine.
import { orbited, type Pixel } from "./camera.ts";
import { NOTHING, still, type Desk, type Pointed, type Shown, type Tool } from "./tool.ts";

/** The press under way. */
interface Held {
  readonly id: number;
  readonly from: Pixel;
  /** Where it was last seen. */
  readonly at: Pixel;
  /** It left the place it was pressed: a drag, not a click. */
  readonly dragged: boolean;
  /** Shift was held: its drag draws a box. */
  readonly boxing: boolean;
}

/** A left press: a Shift-press draws a box. */
const pressOf = ({ id, pixel, modifiers }: Pointed): Held => ({
  id,
  from: pixel,
  at: pixel,
  dragged: false,
  boxing: modifiers.shift,
});

/** A pointer with no press under way: a mouse's or a pen's outlines what it would pick, and
 * nothing once taken away or gone off the canvas. */
function hovering({ phase, kind, ray }: Pointed, desk: Desk): void {
  if (kind !== "touch" && phase !== "up") desk.hover(phase === "move" ? ray : undefined);
}

export function select(): Tool {
  let held: Held | undefined;
  let shown: Shown = NOTHING;

  /** A move of the press: a box drawn, or the camera turned, once it left where it was. */
  function dragged(press: Held, { pixel }: Pointed, { camera, canvas, look }: Desk): Held {
    if (!press.dragged && still(press.from, pixel)) return press;

    if (press.boxing) shown = { box: { from: press.from, to: pixel } };
    else look(orbited(camera, [pixel[0] - press.at[0], pixel[1] - press.at[1]], canvas.height));

    return { ...press, at: pixel, dragged: true };
  }

  /** The press let go: a click, or the box's end. */
  function released(press: Held, { ray, modifiers }: Pointed, desk: Desk): void {
    if (!press.dragged) desk.click(ray, modifiers.shift || modifiers.ctrl || modifiers.meta);
    else if (shown.box !== undefined) desk.box(shown.box);

    shown = NOTHING;
  }

  return {
    pointer: (input, desk) => {
      const { phase, id, button } = input;

      if (phase === "down") held = button === 0 ? pressOf(input) : held;
      else if (held?.id !== id) hovering(input, desk);
      else if (phase === "move") held = dragged(held, input, desk);
      else {
        if (phase === "up") released(held, input, desk);
        else shown = NOTHING;

        held = undefined;
      }
    },
    /** Esc drops a box being drawn. */
    escape: () => {
      if (shown.box === undefined) return false;

      held = undefined;
      shown = NOTHING;

      return true;
    },
    get shown() {
      return shown;
    },
  };
}
