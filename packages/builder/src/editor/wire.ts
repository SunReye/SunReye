// Wire (ADR 31, ADR 35 *Strings: Wire mode*, #960): Verdrahtung's mode. A tap on a module adds it
// to the modules to wire or takes it out; a drag that starts on one selects those the pointer
// crosses, in that order, on any face; a press anywhere else navigates, and a tap there changes
// nothing. The modules to wire are the page's: never stored, no undo step. The menu and the
// toolbar wire them into a string or a new one, unwire them or drop them, each one undo step.
import type { Answer, Id } from "@sunreye/scene";
import type { Pixel, Ray } from "./camera.ts";
import type { Item } from "./menu.ts";
import { NOTHING, still, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";
import { unwiredOf } from "./unwired.ts";
import { isWireAuto, isWireAction, wireInto, stepOf } from "./wire-actions.ts";

interface Held {
  /** The pointer that pressed. */
  readonly id: number;
  readonly from: Pixel;
  /** Where it was last seen. */
  readonly at: Pixel;
  /** It left the place it was pressed: a drag, not a tap. */
  readonly dragged: boolean;
  /** The module it went down on; none, and its drag navigates. */
  readonly on: Id | undefined;
  /** The modules to wire before it: what a second finger puts back. */
  readonly before: readonly Id[];
}

/** The module `ray` strikes first; none where it strikes something else or nothing. */
function moduleAt(ray: Ray, { reads }: Desk): Id | undefined {
  const hit = reads.pick(ray);

  return hit !== null && !("refused" in hit) && hit.kind === "module" ? hit.id : undefined;
}

/** `modules` with `module` added at their end, or taken out where it is among them. */
const toggled = (modules: readonly Id[], module: Id): readonly Id[] =>
  modules.includes(module) ? modules.filter((id) => id !== module) : [...modules, module];

/** What the menu offers for modules to wire: each string, the one the Strings level picked
 * first, a new one, unwired, dropped. */
function itemsOf({ known, string }: Desk): readonly Item[] {
  const strings = known.elements.filter(({ kind }) => kind === "string");
  const picked = strings.filter(({ id }) => id === string);
  const others = strings.filter(({ id }) => id !== string);

  return [
    ...[...picked, ...others].map(({ id, name = "" }) => ({ action: wireInto(id), name })),
    { action: "wire.new" },
    { action: "wire.unwire" },
    { action: "wire.drop" },
  ];
}

class Wire implements ChosenMode {
  #held: Held | undefined;
  #selected: readonly Id[] = [];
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

  /** Esc drops the modules to wire. */
  escape(): boolean {
    if (this.#selected.length === 0 && this.#held === undefined) return false;

    this.#held = undefined;
    this.#select([]);

    return true;
  }

  context(_input: Pointed, desk: Desk): readonly Item[] | undefined {
    return this.#selected.length === 0 ? undefined : itemsOf(desk);
  }

  /** A wiring action: a step taken wires or unwires the modules to wire, and they are dropped;
   * refused, they stay. A face auto-strung leaves to wire the modules it left in no string. */
  act(action: string, desk: Desk): boolean {
    if (!isWireAction(action)) return false;

    const step = stepOf(action, this.#selected);

    if (action === "wire.unwired") this.#select(unwiredOf(desk.reads, desk.known.elements));
    else if (step !== undefined && isWireAuto(action)) this.#strung(desk.steps.answer(step));
    else if (step === undefined || (this.#selected.length > 0 && desk.steps.edit(step)))
      this.#select([]);

    return true;
  }

  /** What auto-stringing answered: the modules its warnings name stay to wire. */
  #strung(answer: Pick<Answer, "warnings"> | undefined): void {
    if (answer !== undefined) this.#select(answer.warnings.flatMap(({ ids }) => ids));
  }

  /** Another step was taken, which may have deleted them: the modules to wire go. */
  forget(): void {
    this.#held = undefined;
    this.#select([]);
  }

  #pressed({ id, pixel, ray }: Pointed, desk: Desk): Held {
    return {
      id,
      from: pixel,
      at: pixel,
      dragged: false,
      on: moduleAt(ray, desk),
      before: this.#selected,
    };
  }

  /** A pointer of the press `held`: its drag, its tap, or the press taken away. */
  #pressing(held: Held, input: Pointed, desk: Desk): Held | undefined {
    if (input.phase === "move") return this.#moved(held, input, desk);

    if (input.phase === "cancel") this.#select(held.before);
    else if (!held.dragged && held.on !== undefined) this.#select(toggled(held.before, held.on));

    return undefined;
  }

  /** A move of the press, once it left where it was: from a module it selects the modules it
   * crosses, from anywhere else it navigates. */
  #moved(held: Held, { pixel, ray }: Pointed, desk: Desk): Held {
    if (!held.dragged && still(held.from, pixel)) return held;

    if (held.on === undefined) desk.navigate([pixel[0] - held.at[0], pixel[1] - held.at[1]]);
    else {
      const crossed = held.dragged ? this.#selected : [held.on];
      const over = moduleAt(ray, desk);

      this.#select(over === undefined || crossed.includes(over) ? crossed : [...crossed, over]);
    }

    return { ...held, at: pixel, dragged: true };
  }

  /** The modules to wire: another object shown only once they changed. */
  #select(modules: readonly Id[]): void {
    if (modules === this.#selected || (modules.length === 0 && this.#selected.length === 0)) return;

    this.#selected = modules;
    this.#shown = modules.length === 0 ? NOTHING : { toWire: modules };
  }
}

export const wire = (): ChosenMode => new Wire();
