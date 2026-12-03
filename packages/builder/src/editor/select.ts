// Select (ADR 31): the default mode. It only selects, and its drags navigate (ADR 32): a click
// selects what it is on, Shift or Ctrl adds or takes out, a Shift-drag draws a box, and any other
// drag navigates the camera without reaching the engine.
import type { Pixel } from "./camera.ts";
import { Lifting } from "./lift.ts";
import { NOTHING, still, type Desk, type Pointed, type Shown, type ChosenMode } from "./mode.ts";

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
function hovering({ phase, kind, ray, pixel }: Pointed, desk: Desk): void {
  if (kind !== "touch" && phase !== "up") desk.hover(phase === "move" ? ray : undefined, pixel);
}

class Select implements ChosenMode {
  #held: Held | undefined;
  #box: Shown = NOTHING;
  readonly #lifting = new Lifting();
  #shown: Shown = NOTHING;
  #made: readonly Shown[] = [];

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    const { phase, id } = input;
    const held = this.#held;

    if (phase === "down") this.#down(input, desk);
    else if (held?.id === id) this.#held = this.#pressing(held, input, desk);
    else hovering(input, desk);

    this.#refresh();
  }

  /** Esc drops a box being drawn, or puts a held module back. */
  escape(desk: Desk): boolean {
    if (this.#box.box === undefined && this.#lifting.shown.lifted === undefined) return false;

    this.#held = undefined;
    this.#box = NOTHING;
    this.#lifting.cancelled(desk);
    this.#refresh();

    return true;
  }

  tick(desk: Desk): void {
    this.#lifting.tick(desk);
    this.#refresh();
  }

  /** A pointer went down: a press of the left button, which may lift a module, unless another
   * press is held, whose module a second finger puts back. */
  #down(input: Pointed, desk: Desk): void {
    const held = this.#held;

    if (held !== undefined && held.id !== input.id) {
      this.#lifting.cancelled(desk);

      return;
    }

    this.#held = input.button === 0 ? pressOf(input) : held;

    if (input.button === 0 && !input.modifiers.shift) this.#lifting.pressed(input, desk);
  }

  /** A pointer of the press `press`: the lift's drag, else Select's own. */
  #pressing(press: Held, input: Pointed, desk: Desk): Held | undefined {
    if (input.phase === "move")
      return this.#lifting.moved(input, press.from, desk)
        ? press
        : this.#dragged(press, input, desk);

    if (input.phase === "cancel") {
      this.#lifting.cancelled(desk);
      this.#box = NOTHING;
    } else if (!this.#lifting.released(input, desk)) this.#released(press, input, desk);

    return undefined;
  }

  /** A move of the press: a box drawn, or the camera turned, once it left where it was. */
  #dragged(press: Held, { pixel }: Pointed, { navigate }: Desk): Held {
    if (!press.dragged && still(press.from, pixel)) return press;

    if (press.boxing) this.#box = { box: { from: press.from, to: pixel } };
    else navigate([pixel[0] - press.at[0], pixel[1] - press.at[1]]);

    return { ...press, at: pixel, dragged: true };
  }

  /** The press let go: a click, or the box's end. */
  #released(press: Held, { ray, modifiers }: Pointed, desk: Desk): void {
    if (!press.dragged) desk.click(ray, modifiers.shift || modifiers.ctrl || modifiers.meta);
    else if (this.#box.box !== undefined) desk.box(this.#box.box);

    this.#box = NOTHING;
  }

  /** What shows: the box, or a held module; another object only once either changed. */
  #refresh(): void {
    const from = [this.#box, this.#lifting.shown];

    if (from.every((part, at) => part === this.#made[at])) return;

    this.#made = from;

    const lifting = this.#lifting.shown;

    this.#shown = Object.keys(lifting).length === 0 ? this.#box : { ...this.#box, ...lifting };
  }
}

export const select = (): ChosenMode => new Select();
