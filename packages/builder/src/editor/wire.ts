// Wire (ADR 31, ADR 35 *Strings: Wire mode*, #960, #972, #1023, #1024): Verdrahtung's mode. A tap on a
// module adds it to the modules to wire or takes it out. A drag that starts on a module in no
// string draws a string through the modules in no string it crosses, in that order, on any face,
// a chip at the pointer saying whether they fit its input, and letting go wires those that fit
// into a new one, one undo step; begun on a string's last module it
// extends that string; begun on another wired module it wires nothing and names its string. No
// drag unwires. A press anywhere else navigates, and a tap there changes nothing. A module under
// a micro-inverter stands for its micro-inverter, which is wired into AC circuits; a selection
// holds modules or micro-inverters, never both: a tap on the other kind starts it over, and a
// drag keeps to the kind it started on. What is to wire is the page's: never stored, no undo
// step. The menu and the toolbar wire it into a string or a circuit or a new one, unwire it or
// drop it, each one undo step.
import type { Answer, Id } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import type { Item } from "./menu.ts";
import { NOTHING, still, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";
import {
  inputOf,
  isWireAuto,
  isWireAction,
  isWireInput,
  stepOf,
  type WireAction,
  type WireInput,
} from "./wire-actions.ts";
import { crossing, gathered, gaugeOf, intoOf, releaseOf, startOf } from "./wire-drag.ts";
import {
  drawingFrom,
  itemsOf,
  modulesUnder,
  NONE,
  putOn,
  toggled,
  wirableAt,
  type Drawing,
  type ToWire,
  type Wirable,
} from "./wire-picks.ts";
import { shownOf, type Gauge, type Settled } from "./wire-shown.ts";

interface Held {
  /** The pointer that pressed. */
  readonly id: number;
  readonly from: Pixel;
  /** Where it was last seen. */
  readonly at: Pixel;
  /** It left the place it was pressed: a drag, not a tap. */
  readonly dragged: boolean;
  /** What it went down on; none, and its drag navigates. */
  readonly on: Wirable | undefined;
  /** What its drag does, where it went down on a module. */
  readonly drawing: Drawing | undefined;
  /** What was to wire before it: what a second finger puts back. */
  readonly before: ToWire;
}

class Wire implements ChosenMode {
  #held: Held | undefined;
  #selected: ToWire = NONE;
  /** The modules under the micro-inverters to wire. */
  #modules: readonly Id[] = [];
  /** What the last drag made or extended, named, or left past the limit. */
  #settled: Settled = {};
  /** What the chip says while a drag draws. */
  #gauge: Gauge | undefined;
  #shown: Shown = NOTHING;

  get shown(): Shown {
    return this.#shown;
  }

  pointer(input: Pointed, desk: Desk): void {
    const held = this.#held;

    if (input.phase === "down") {
      // A second pointer while one is held selects nothing of its own.
      if (input.button === 0 && held === undefined) this.#held = this.#pressed(input, desk);
    } else if (held?.id === input.id) this.#held = this.#pressing(held, input, desk);
  }

  /** Esc drops what is to wire, and what the last drag made, named or left. */
  escape(): boolean {
    const held = this.#selected.ids.length > 0 || this.#held !== undefined;

    if (!held && Object.keys(this.#settled).length === 0) return false;

    this.forget();

    return true;
  }

  context(_input: Pointed, desk: Desk): readonly Item[] | undefined {
    return this.#selected.ids.length === 0
      ? undefined
      : itemsOf(desk, this.#selected.microInverter);
  }

  /** A wiring action: a step taken wires or unwires what is to wire, and it is dropped; refused,
   * it stays. A face auto-strung leaves to wire the modules it left in no string. */
  act(asked: string, desk: Desk): boolean {
    // Enter takes the action the menu lights.
    const action = asked === "confirm" ? this.#enterOf(desk) : asked;

    if (action === undefined || !isWireAction(action)) return false;

    if (isWireInput(action)) {
      this.#input(action, desk);

      return true;
    }

    // Any other wiring step leaves the string the last drag made to the list.
    this.#settle({});

    const chosen = gathered(action, desk);

    if (chosen === undefined) this.#stepped(action, desk);
    else this.#select(chosen, desk);

    return true;
  }

  /** What Enter wires the modules to wire into: the string the menu lights; none with none. */
  #enterOf(desk: Desk): string | undefined {
    const { ids, microInverter } = this.#selected;

    return ids.length === 0 ? undefined : itemsOf(desk, microInverter)[0]?.action;
  }

  /** A step taken wires or unwires what is to wire, and it is dropped; refused, it stays. */
  #stepped(action: WireAction, desk: Desk): void {
    const step = stepOf(action, this.#selected.ids);

    if (step !== undefined && isWireAuto(action)) this.#strung(desk.steps.answer(step));
    else if (step === undefined || (this.#selected.ids.length > 0 && desk.steps.edit(step)))
      this.#select(NONE);
  }

  /** The string the last drag made or extended put on another input. */
  #input(action: WireInput, desk: Desk): void {
    const { made } = this.#settled;

    if (made !== undefined) putOn(made, inputOf(action), desk);
  }

  /** What auto-stringing answered: the modules its warnings name stay to wire. */
  #strung(answer: Pick<Answer, "warnings"> | undefined): void {
    if (answer !== undefined)
      this.#select({ ids: answer.warnings.flatMap(({ ids }) => ids), microInverter: false });
  }

  /** Another step was taken, which may have deleted them: what is to wire goes, and what the
   * last drag made. */
  forget(): void {
    this.#held = undefined;
    this.#gauge = undefined;
    this.#settle({});
    this.#select(NONE);
  }

  #pressed({ id, pixel, ray }: Pointed, desk: Desk): Held {
    const on = wirableAt(ray, desk);

    return {
      id,
      from: pixel,
      at: pixel,
      dragged: false,
      on,
      drawing: on === undefined ? undefined : drawingFrom(on, desk),
      before: this.#selected,
    };
  }

  /** A pointer of the press `held`: its drag, its tap, or the press taken away. */
  #pressing(held: Held, input: Pointed, desk: Desk): Held | undefined {
    if (input.phase === "move") return this.#moved(held, input, desk);

    const gauge = this.#gauge;

    this.#gauge = undefined;

    if (input.phase === "cancel") this.#select(held.before, desk);
    else if (held.dragged) this.#drawn(held, gauge?.fits, desk);
    else if (held.on !== undefined) {
      this.#settle({});
      this.#select(toggled(held.before, held.on), desk);
    }

    this.#show();

    return undefined;
  }

  /** A drag from a module let go: what it crossed wired into a new string or circuit, or into the
   * one it extends, as many as `fits`; its one module gathered, as a tap that slipped. */
  #drawn({ drawing, on, before }: Held, fits: number | undefined, desk: Desk): void {
    const ids = this.#selected.ids;
    const release = releaseOf(drawing, ids);

    if (release === "tap" && on !== undefined) this.#select(toggled(before, on), desk);
    else if (release !== undefined && release !== "tap")
      this.#wired(ids, Math.min(fits ?? ids.length, ids.length), release, desk);
  }

  /** The first `fits` of `ids` wired `into` a string or circuit, or a new one, which the bar
   * names, and how many were left past the limit; refused, they stay to wire and the status line
   * says why. */
  #wired(ids: readonly Id[], fits: number, into: "new" | Id, desk: Desk): void {
    const left = ids.length - fits;

    const unfit =
      left > 0 ? { count: left, microInverter: this.#selected.microInverter } : undefined;

    const answer =
      fits > 0 ? desk.steps.answer({ op: "wire", ids: ids.slice(0, fits), into }) : undefined;

    if (fits > 0 && answer === undefined) return;

    this.#settle({ made: into === "new" ? answer?.created[0] : into, unfit });
    this.#select(NONE);
  }

  /** A move of the press, once it left where it was: from a module it draws or names the string
   * its module is in; from anywhere else it navigates. */
  #moved(held: Held, input: Pointed, desk: Desk): Held {
    const { pixel, ray } = input;

    if (!held.dragged && still(held.from, pixel)) return held;

    const { on, drawing } = held;

    if (on === undefined || drawing === undefined)
      desk.navigate([pixel[0] - held.at[0], pixel[1] - held.at[1]]);
    else if (drawing.does === "name") {
      this.#settle({ named: drawing.into });
      this.#select(held.before, desk);
    } else this.#drawing(held, { on, drawing, over: wirableAt(ray, desk), input }, desk);

    return { ...held, at: pixel, dragged: true };
  }

  /** A drag drawing from `on`: through those in no string it crosses, of the kind it started on,
   * the chip at the pointer. Its first move leaves the string the last drag made to the list. */
  #drawing(held: Held, { on, drawing, over, input }: Drawn, desk: Desk): void {
    if (!held.dragged) this.#settle({});

    const crossed = held.dragged ? this.#selected.ids : startOf(drawing, on);
    const ids = crossing(crossed, over, on, desk);

    this.#gauge = gaugeOf(ids, intoOf(drawing), on, input, desk);
    this.#select({ ids, microInverter: on.microInverter }, desk);
    this.#show();
  }

  /** What the last drag made or extended, named, or left past the limit. */
  #settle(settled: Settled): void {
    this.#settled = settled;
    this.#show();
  }

  /** What is to wire: another object only once it changed. Micro-inverters show their modules,
   * as `desk` reads them. */
  #select(chosen: ToWire, desk?: Desk): void {
    const before = this.#selected;

    const same =
      chosen.microInverter === before.microInverter &&
      chosen.ids.length === before.ids.length &&
      chosen.ids.every((id, at) => id === before.ids[at]);

    if (same) return;

    this.#selected = chosen;
    this.#modules =
      chosen.microInverter && desk !== undefined ? modulesUnder(chosen.ids, desk) : [];
    this.#show();
  }

  #show(): void {
    this.#shown = shownOf({
      toWire: this.#selected,
      modules: this.#modules,
      settled: this.#settled,
      gauge: this.#gauge,
    });
  }
}

/** A drag drawing: from what, how, over what now, at which pointer. */
interface Drawn {
  readonly on: Wirable;
  readonly drawing: Exclude<Drawing, { does: "name" }>;
  readonly over: Wirable | undefined;
  readonly input: Pointed;
}

export const wire = (): ChosenMode => new Wire();
