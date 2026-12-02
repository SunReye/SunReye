// Wire (ADR 31, ADR 35 *Strings: Wire mode*, #960, #972, #1023): Verdrahtung's mode. A tap on a
// module adds it to the modules to wire or takes it out. A drag that starts on a module in no
// string draws a string through the modules in no string it crosses, in that order, on any face,
// and letting go wires them into a new one, one undo step; begun on a string's last module it
// extends that string; begun on another wired module it wires nothing and names its string. No
// drag unwires. A press anywhere else navigates, and a tap there changes nothing. A module under
// a micro-inverter stands for its micro-inverter, which is wired into AC circuits; a selection
// holds modules or micro-inverters, never both: a tap on the other kind starts it over, and a
// drag keeps to the kind it started on. What is to wire is the page's: never stored, no undo
// step. The menu and the toolbar wire it into a string or a circuit or a new one, unwire it or
// drop it, each one undo step.
import type { Answer, Id } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import { circuitsOf } from "./circuits.ts";
import type { Item } from "./menu.ts";
import { NOTHING, still, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";
import { unwiredOf } from "./unwired.ts";
import {
  inputOf,
  isWireAuto,
  isWireAction,
  isWireInput,
  stepOf,
  type WireInput,
} from "./wire-actions.ts";
import {
  drawingFrom,
  itemsOf,
  modulesUnder,
  NONE,
  putOn,
  toggled,
  wirableAt,
  wiredOf,
  type Drawing,
  type ToWire,
  type Wirable,
} from "./wire-picks.ts";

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
  /** What the last drag made or extended: the bar names it. */
  #made: Id | undefined;
  /** What the wired module the drag began on is in. */
  #named: Id | undefined;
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

  /** Esc drops what is to wire, and what the last drag made or named. */
  escape(): boolean {
    const held = this.#selected.ids.length > 0 || this.#held !== undefined;

    if (!held && this.#made === undefined && this.#named === undefined) return false;

    this.#held = undefined;
    this.#settle({});
    this.#select(NONE);

    return true;
  }

  context(_input: Pointed, desk: Desk): readonly Item[] | undefined {
    return this.#selected.ids.length === 0
      ? undefined
      : itemsOf(desk, this.#selected.microInverter);
  }

  /** A wiring action: a step taken wires or unwires what is to wire, and it is dropped; refused,
   * it stays. A face auto-strung leaves to wire the modules it left in no string. */
  act(action: string, desk: Desk): boolean {
    if (!isWireAction(action)) return false;

    if (isWireInput(action)) {
      this.#input(action, desk);

      return true;
    }

    // Any other wiring step leaves the string the last drag made to the list.
    this.#settle({});

    const step = stepOf(action, this.#selected.ids);

    if (action === "wire.unwired")
      this.#select({ ids: unwiredOf(desk.reads, desk.known.elements), microInverter: false });
    else if (action === "wire.unwiredMicroInverters")
      this.#select(
        {
          ids: circuitsOf(desk.reads, desk.known.elements).unwiredMicroInverters,
          microInverter: true,
        },
        desk,
      );
    else if (step !== undefined && isWireAuto(action)) this.#strung(desk.steps.answer(step));
    else if (step === undefined || (this.#selected.ids.length > 0 && desk.steps.edit(step)))
      this.#select(NONE);

    return true;
  }

  /** The string the last drag made or extended put on another input. */
  #input(action: WireInput, desk: Desk): void {
    if (this.#made !== undefined) putOn(this.#made, inputOf(action), desk);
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

    if (input.phase === "cancel") this.#select(held.before, desk);
    else if (held.dragged) this.#drawn(held, desk);
    else if (held.on !== undefined) {
      this.#settle({});
      this.#select(toggled(held.before, held.on), desk);
    }

    return undefined;
  }

  /** A drag from a module let go: what it crossed, more than its first module, wired into a new string or circuit, or into the
   * one it extends. Refused, they stay to wire and the status line says why. */
  #drawn({ drawing, on, before }: Held, desk: Desk): void {
    const ids = this.#selected.ids;

    if (drawing === undefined || drawing.does === "name" || ids.length === 0) return;

    // A new string's drag that crossed only its first module was a tap that slipped.
    if (drawing.does === "new" && on !== undefined && ids.length === 1) {
      this.#select(toggled(before, on), desk);

      return;
    }

    const into = drawing.does === "new" ? "new" : drawing.into;
    const answer = desk.steps.answer({ op: "wire", ids, into });

    if (answer === undefined) return;

    const made = drawing.does === "new" ? answer.created[0] : drawing.into;

    this.#settle(made === undefined ? {} : { made });
    this.#select(NONE);
  }

  /** A move of the press, once it left where it was: from a module it draws through those in no
   * string it crosses, of the kind it started on, or names the string its module is in; from
   * anywhere else it navigates. */
  #moved(held: Held, { pixel, ray }: Pointed, desk: Desk): Held {
    if (!held.dragged && still(held.from, pixel)) return held;

    const { on, drawing } = held;

    if (on === undefined || drawing === undefined)
      desk.navigate([pixel[0] - held.at[0], pixel[1] - held.at[1]]);
    else if (drawing.does === "name") {
      this.#settle({ named: drawing.into });
      this.#select(held.before, desk);
    } else {
      if (!held.dragged) this.#settle({});

      // A string extended starts after its last module, which it holds already.
      const first = drawing.does === "new" ? [on.id] : [];
      const crossed = held.dragged ? this.#selected.ids : first;
      const over = wirableAt(ray, desk);
      const kept = over?.microInverter === on.microInverter && over.id !== on.id;

      // A drag never unwires: a wired module is passed over.
      const joins =
        over !== undefined &&
        kept &&
        !crossed.includes(over.id) &&
        wiredOf(over, desk) === undefined;

      this.#select(
        { ids: joins ? [...crossed, over.id] : crossed, microInverter: on.microInverter },
        desk,
      );
    }

    return { ...held, at: pixel, dragged: true };
  }

  /** What the last drag made or extended, and what one named. */
  #settle({ made, named }: Readonly<Pick<Shown, "made" | "named">>): void {
    if (made === this.#made && named === this.#named) return;

    this.#made = made;
    this.#named = named;
    this.#shown = this.#showing(this.#selected, this.#shown.toWireModules);
  }

  /** What is to wire: another object shown only once it changed. Micro-inverters show their
   * modules, as `desk` reads them. */
  #select(chosen: ToWire, desk?: Desk): void {
    const before = this.#selected;

    const same =
      chosen.microInverter === before.microInverter &&
      chosen.ids.length === before.ids.length &&
      chosen.ids.every((id, at) => id === before.ids[at]);

    if (same) return;

    this.#selected = chosen;
    this.#shown = this.#showing(
      chosen,
      chosen.microInverter && desk !== undefined ? modulesUnder(chosen.ids, desk) : [],
    );
  }

  /** What is shown of `chosen`, micro-inverters with their `modules`, and what the last drag made
   * or named. */
  #showing({ ids, microInverter }: ToWire, modules: readonly Id[] = []): Shown {
    const settled = {
      ...(this.#made !== undefined && { made: this.#made }),
      ...(this.#named !== undefined && { named: this.#named }),
    };

    if (ids.length === 0) return settled;

    if (!microInverter) return { ...settled, toWire: ids };

    return { ...settled, toWire: ids, toWireKind: "microInverter", toWireModules: modules };
  }
}

export const wire = (): ChosenMode => new Wire();
