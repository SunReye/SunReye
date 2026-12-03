// The controller's pointer routing (ADR 31, ADR 32, #908): a pointer goes to the views' hands
// first; what they leave goes to the mode, the right button and a long press open the menu, a
// double click enters Edit shape. The press's meanings are `presses.ts`'.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor's parts, driven in place. */
import type { Id } from "@sunreye/scene";
import { itemsFor, shownIn, type Item } from "./menu.ts";
import type { Pixel } from "./camera.ts";
import { ENTERING } from "./modes.ts";
import type { Desk, Pointed, PointerInput } from "./mode.ts";
import type { Toggle } from "./keys.ts";
import { Presses, type Toggles } from "./presses.ts";
import type { Workings } from "./workings.ts";

export class Pointing {
  readonly #reach: Workings;
  /** What a mode pressed on a canvas reaches. */
  readonly #desk: (name: string) => Desk;
  readonly #presses: Presses;

  constructor(reach: Workings, desk: (name: string) => Desk) {
    this.#reach = reach;
    this.#desk = desk;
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
    const { views, picks, chosen } = this.#reach;
    const desk = this.#desk;
    const canvas = input.canvas ?? views.first;
    const pixel = views.pixelOf(canvas, input.ray);

    if (pixel === undefined) return;

    const pointed = { ...this.#presses.modified(input), pixel };
    const hands = views.pointer(canvas, pointed);

    if (hands.dropped !== undefined)
      chosen().pointer({ ...pointed, id: hands.dropped, phase: "cancel" }, desk(canvas));

    if (hands.taken) {
      picks.close();
      this.#presses.drop();
    } else if (pointed.button === 2) this.#menu(pointed, canvas);
    else if (!this.#presses.spent(pointed)) this.#pressed(pointed, canvas);
  }

  /** A finger held long enough stands for the right click: the mode gives its press up. */
  held(): void {
    const { chosen, views } = this.#reach;

    chosen().tick?.(this.#desk(views.first));

    // A drag that began under the finger is the finger's, and so is a module it lifted: it is no
    // long press.
    if (this.#reach.drag.running || chosen().shown.lifted !== undefined) {
      this.#presses.drop();

      return;
    }

    const due = this.#presses.due();

    if (due === undefined) return;

    const canvas = due.canvas ?? this.#reach.views.first;

    this.#reach.chosen().pointer({ ...due, phase: "cancel" }, this.#desk(canvas));
    this.#open({ ...due, button: 2, phase: "up" }, canvas);
  }

  /** A press the hands left to the mode: it goes there, and a second click of a double click is
   * on an object, no press that drags a handle. */
  #pressed(pointed: Readonly<Pointed>, canvas: string): void {
    const { picks, chosen, drag, mode, enter } = this.#reach;
    const desk = this.#desk;

    if (pointed.phase === "down") picks.close();

    // A finger that lifted a module and let go without moving opens the menu (ADR 31 *Touch*).
    const menu =
      pointed.kind === "touch" &&
      pointed.phase === "up" &&
      !drag.running &&
      chosen().shown.lifted !== undefined;

    chosen().pointer(pointed, desk(canvas));

    if (menu) this.#open({ ...pointed, button: 2 }, canvas);
    this.#presses.watch(pointed, drag.running);

    if (this.#presses.doubled(pointed, drag.running) && ENTERING.includes(mode())) enter(canvas);
  }

  /** Selects the object of list row `id`: a string's, and `wire` enters Wire; none in a drag. */
  select(id: Id, wire: () => void): void {
    const { drag, time, surfaces } = this.#reach;

    if (drag.running) return;

    time.stop();

    const { stringing } = surfaces.listing;

    const wiring = stringing.pick(id);

    // A string or AC circuit picked is selected too: its page opens and what it holds lights
    // (#1027).
    if (!wiring || stringing.picked === id) surfaces.listing.select(id);

    if (wiring) wire();
  }

  /** The selection's menu at `at`: what a right click on it offers but where it needs a spot. */
  menuAt(at: Pixel): void {
    const { picks, modes, views, surfaces } = this.#reach;
    const { filter, picked, known } = picks;

    const all = [
      ...itemsFor(picked, modes(), filter.pickable, known.partless),
      ...surfaces.adding.cleared,
      ...views.roofable(views.first, picked),
    ];

    picks.open(at, shownIn(filter, all, picks.sheeted()), true);
  }

  /** The right button let go where it was pressed opens the menu. */
  #menu(pointed: Readonly<Pointed>, canvas: string): void {
    if (!this.#reach.drag.running && this.#presses.rightClicked(pointed))
      this.#open(pointed, canvas);
  }

  /** Opens the menu where `pointed` is, on `canvas`: what the mode held goes. */
  #open(pointed: Readonly<Pointed>, canvas: string): void {
    const { views, picks, surfaces, chosen, modes } = this.#reach;
    const desk = this.#desk;
    const own = chosen().context?.(pointed, desk(canvas));

    if (own !== undefined) {
      picks.open(pointed.pixel, own);

      return;
    }

    // Read once the click has picked and the level followed: the modes and what is added are the
    // landed level's.
    const more = (): readonly Item[] => [
      ...surfaces.adding.menu(pointed.ray),
      ...views.menu(canvas, pointed.ray),
      ...views.roofable(canvas, picks.picked),
    ];

    picks.menu(pointed.ray, pointed.pixel, modes, more);
    chosen().forget?.();
  }
}
