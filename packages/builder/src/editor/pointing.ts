// The controller's pointer routing (ADR 31, ADR 32, #908): a pointer goes to the cameras' hands
// first; what they leave goes to the mode, the right button and a long press open the menu, a
// double click enters Edit shape. The press's meanings are `presses.ts`'.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts, driven in place. */
import type { Steps } from "./steps.ts";
import type { Mode } from "./filter.ts";
import type { Picks } from "./picks.ts";
import type { Toggle } from "./keys.ts";
import { Presses, type Toggles } from "./presses.ts";
import type { Surfaces } from "./surfaces.ts";
import { ENTERING, type Desk, type PointerInput, type Pointed, type Tool } from "./tools.ts";
import type { Views } from "./views.ts";

/** What pointer routing reaches of the editor. */
export interface Routing {
  readonly cameras: Views;
  readonly picks: Picks;
  readonly steps: Steps;
  readonly surfaces: Surfaces;
  readonly now: () => number;
  /** The mode chosen now, its tool, and the modes the filter offers. */
  readonly mode: () => Mode;
  readonly tool: () => Tool;
  readonly modes: () => readonly Mode[];
  /** What a mode pressed on canvas `name` reaches. */
  readonly desk: (name: string) => Desk;
  /** A double click on an object: enters Edit shape. */
  readonly enter: () => void;
}

export class Pointing {
  readonly #reach: Routing;
  readonly #presses: Presses;

  constructor(reach: Routing) {
    this.#reach = reach;
    this.#presses = new Presses(reach.now);
  }

  get shown(): Toggles {
    return this.#presses.shown;
  }

  toggle(toggle: Toggle): void {
    this.#presses.toggle(toggle);
  }

  /** Mehrfach goes off, as Esc or another mode does. */
  off(): void {
    this.#presses.off();
  }

  /** `input` told to the cameras' hands, then to what they leave. */
  pointer(input: Readonly<PointerInput>): void {
    const { cameras, picks, tool, desk } = this.#reach;
    const canvas = input.canvas ?? cameras.first;
    const pixel = cameras.pixelOf(canvas, input.ray);

    if (pixel === undefined) return;

    const pointed = { ...this.#presses.modified(input), pixel };
    const hands = cameras.pointer(canvas, pointed);

    if (hands.dropped !== undefined)
      tool().pointer({ ...pointed, id: hands.dropped, phase: "cancel" }, desk(canvas));

    if (hands.taken) {
      picks.close();
      this.#presses.drop();
    } else if (pointed.button === 2) this.#menu(pointed, canvas);
    else if (!this.#presses.spent(pointed)) this.#pressed(pointed, canvas);
  }

  /** A finger held long enough stands for the right click: the mode gives its press up. */
  held(): void {
    // A drag that began under the finger is the finger's: it is no long press.
    if (this.#reach.steps.drag.running) {
      this.#presses.drop();

      return;
    }

    const due = this.#presses.due();

    if (due === undefined) return;

    const canvas = due.canvas ?? this.#reach.cameras.first;

    this.#reach.tool().pointer({ ...due, phase: "cancel" }, this.#reach.desk(canvas));
    this.#open({ ...due, button: 2, phase: "up" }, canvas);
  }

  /** A press the hands left to the mode: it goes there, and a second click of a double click is
   * on an object, no press that drags a handle. */
  #pressed(pointed: Readonly<Pointed>, canvas: string): void {
    const { picks, tool, desk, steps, mode, enter } = this.#reach;

    if (pointed.phase === "down") picks.close();

    tool().pointer(pointed, desk(canvas));
    this.#presses.watch(pointed, steps.drag.running);

    if (this.#presses.doubled(pointed, steps.drag.running) && ENTERING.includes(mode())) enter();
  }

  /** The right button let go where it was pressed opens the menu. */
  #menu(pointed: Readonly<Pointed>, canvas: string): void {
    if (!this.#reach.steps.drag.running && this.#presses.rightClicked(pointed))
      this.#open(pointed, canvas);
  }

  /** Opens the menu where `pointed` is, on `canvas`: what the mode held goes. */
  #open(pointed: Readonly<Pointed>, canvas: string): void {
    const { cameras, picks, surfaces, tool, modes, desk } = this.#reach;
    const own = tool().context?.(pointed, desk(canvas));

    if (own !== undefined) {
      picks.open(pointed.pixel, own);

      return;
    }

    const more = [...surfaces.menu(pointed.ray), ...cameras.menu(canvas, pointed.ray)];

    picks.menu(pointed.ray, pointed.pixel, modes(), more);
    tool().forget?.();
  }
}
