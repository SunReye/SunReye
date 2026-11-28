// What a press means beyond the mode's own (ADR 31 *Touch*, #929): the right button's click, a
// double click, a finger held until it stands for the right click, and the mode bar's two toggles,
// Mehrfach for Shift and Snap for Alt, folded into the modifiers the mode sees. Judged on the
// editor's clock, so a test holds the time.
import { Clicks } from "./clicks.ts";
import type { Toggle } from "./keys.ts";
import { Button, still, type Modifiers, type PointerInput, type Pointed } from "./tool.ts";

/** Milliseconds a finger is held, without moving, for a long press. */
const LONG = 500;

/** What the touch surfaces show. */
export interface Toggles {
  /** Mehrfach is on: a tap adds or takes out, a one-finger drag draws a box. */
  readonly multiple: boolean;
  /** Snapping is on; Snap off stands for Alt held. */
  readonly snapping: boolean;
  /** A finger is held that becomes a long press: the host ticks until it does or is lifted. */
  readonly holding: boolean;
}

export class Presses {
  readonly #now: () => number;
  readonly #clicks: Clicks;
  readonly #right = new Button();
  /** The finger that may become a long press, and when it went down. */
  #armed: { readonly pointed: Pointed; readonly since: number } | undefined;
  /** The fingers whose long press was taken: what is left of their gesture is nobody's. */
  readonly #spent = new Set<number>();
  #multiple = false;
  #snapping = true;
  #shown: Toggles = { multiple: false, snapping: true, holding: false };

  constructor(now: () => number) {
    this.#now = now;
    this.#clicks = new Clicks(now);
  }

  /** What the toggles and the held finger show now: another object whenever that changes. */
  get shown(): Toggles {
    const holding = this.#armed !== undefined;
    const { multiple, snapping } = this.#shown;

    if (
      multiple !== this.#multiple ||
      snapping !== this.#snapping ||
      holding !== this.#shown.holding
    )
      this.#shown = { multiple: this.#multiple, snapping: this.#snapping, holding };

    return this.#shown;
  }

  /** Turns `toggle` over. */
  toggle(toggle: Toggle): void {
    if (toggle === "multiple") this.#multiple = !this.#multiple;
    else this.#snapping = !this.#snapping;
  }

  /** Mehrfach goes off, as Esc or another mode does. */
  off(): void {
    this.#multiple = false;
  }

  /** `input` with the toggles' keys held: Mehrfach is Shift, Snap off is Alt. */
  modified(input: Readonly<PointerInput>): PointerInput {
    const { shift, alt }: Modifiers = input.modifiers;

    if (!this.#multiple && this.#snapping) return input;

    return {
      ...input,
      modifiers: {
        ...input.modifiers,
        shift: shift || this.#multiple,
        alt: alt || !this.#snapping,
      },
    };
  }

  /** Answers whether `pointed` lets go of a right press where it was pressed. */
  rightClicked(pointed: Readonly<Pointed>): boolean {
    return this.#right.clicked(pointed);
  }

  /** Answers whether `pointed` lets go of the second click of a double click. */
  doubled(pointed: Readonly<Pointed>, dragging: boolean): boolean {
    return this.#clicks.doubled(pointed, dragging);
  }

  /** A touch pointer's phase: a finger that went down and drags nothing may become a long press;
   * moving off its place, or lifting, ends that. */
  watch(pointed: Readonly<Pointed>, dragging: boolean): void {
    if (pointed.kind !== "touch") return;

    const { phase, id, pixel } = pointed;

    if (phase === "down") this.#armed = dragging ? undefined : { pointed, since: this.#now() };
    else if (
      this.#armed?.pointed.id === id &&
      (phase !== "move" || !still(this.#armed.pointed.pixel, pixel))
    )
      this.#armed = undefined;
  }

  /** Whether the rest of a gesture, `pointed`, is nobody's: its long press was taken. The lift
   * ends it. */
  spent({ phase, id }: Readonly<Pointed>): boolean {
    if (!this.#spent.has(id)) return false;

    if (phase === "up" || phase === "cancel") this.#spent.delete(id);

    return true;
  }

  /** The finger held long enough to stand for the right click, now taken: none for a finger not
   * held that long. */
  due(): Pointed | undefined {
    const armed = this.#armed;

    if (armed === undefined || this.#now() - armed.since < LONG) return undefined;

    this.#armed = undefined;
    this.#spent.add(armed.pointed.id);

    return armed.pointed;
  }

  /** A second finger came down, or the gesture was taken: no finger is held. */
  drop(): void {
    this.#armed = undefined;
  }
}
