// Wire (ADR 31, ADR 35 *Strings: Wire mode*, #960, #972): Verdrahtung's mode. A tap on a module
// adds it to the modules to wire or takes it out; a drag that starts on one selects those the
// pointer crosses, in that order, on any face; a press anywhere else navigates, and a tap there
// changes nothing. A module under a micro-inverter stands for its micro-inverter, which is wired
// into AC circuits; a selection holds modules or micro-inverters, never both: a tap on the other
// kind starts it over, and a drag keeps to the kind it started on. What is to wire is the
// page's: never stored, no undo step. The menu and the toolbar wire it into a string or a circuit
// or a new one, unwire it or drop it, each one undo step.
import type { Answer, Id } from "@sunreye/scene";
import type { Pixel, Ray } from "./camera.ts";
import { circuitsOf } from "./circuits.ts";
import type { Item } from "./menu.ts";
import { NOTHING, still, type ChosenMode, type Desk, type Pointed, type Shown } from "./mode.ts";
import { unwiredOf } from "./unwired.ts";
import { isWireAuto, isWireAction, wireInto, stepOf } from "./wire-actions.ts";

/** What a press can select: a module, or the micro-inverter one is under. */
interface Wirable {
  readonly id: Id;
  readonly microInverter: boolean;
}

/** What is to wire: modules, or micro-inverters. */
interface ToWire {
  readonly ids: readonly Id[];
  readonly microInverter: boolean;
}

const NONE: ToWire = { ids: [], microInverter: false };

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
  /** What was to wire before it: what a second finger puts back. */
  readonly before: ToWire;
}

/** What `ray` strikes first, where it is a module: its micro-inverter, where it has one. */
function wirableAt(ray: Ray, { reads }: Desk): Wirable | undefined {
  const hit = reads.pick(ray);

  if (hit === null || "refused" in hit || hit.kind !== "module") return undefined;

  return hit.microInverter === undefined
    ? { id: hit.id, microInverter: false }
    : { id: hit.microInverter, microInverter: true };
}

/** `chosen` with `one` added at its end, or taken out where it is among them; started over with
 * `one` where it is of another kind. */
function toggled(chosen: ToWire, one: Wirable): ToWire {
  if (chosen.ids.length > 0 && chosen.microInverter !== one.microInverter)
    return { ids: [one.id], microInverter: one.microInverter };

  const ids = chosen.ids.includes(one.id)
    ? chosen.ids.filter((id) => id !== one.id)
    : [...chosen.ids, one.id];

  return { ids, microInverter: one.microInverter };
}

/** What the menu offers for what is to wire: each string, or each AC circuit for
 * micro-inverters, the one the Strings level picked first, a new one, unwired, dropped. */
function itemsOf({ known, string }: Desk, micro: boolean): readonly Item[] {
  const kind = micro ? "acCircuit" : "string";
  const rows = known.elements.filter((element) => element.kind === kind);
  const picked = rows.filter(({ id }) => id === string);
  const others = rows.filter(({ id }) => id !== string);

  return [
    ...[...picked, ...others].map(({ id, name = "" }) => ({ action: wireInto(id), name })),
    { action: "wire.new" },
    { action: "wire.unwire" },
    { action: "wire.drop" },
  ];
}

/** The modules under `micros`, in their order, as `desk` reads them. */
function modulesUnder(micros: readonly Id[], { reads }: Desk): readonly Id[] {
  const reading = reads.read(micros);

  if ("refused" in reading) return [];

  return micros.flatMap((micro) => {
    const value = reading.derived.get(micro);

    return value?.kind === "microInverter" ? value.modules : [];
  });
}

class Wire implements ChosenMode {
  #held: Held | undefined;
  #selected: ToWire = NONE;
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

  /** Esc drops what is to wire. */
  escape(): boolean {
    if (this.#selected.ids.length === 0 && this.#held === undefined) return false;

    this.#held = undefined;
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

  /** What auto-stringing answered: the modules its warnings name stay to wire. */
  #strung(answer: Pick<Answer, "warnings"> | undefined): void {
    if (answer !== undefined)
      this.#select({ ids: answer.warnings.flatMap(({ ids }) => ids), microInverter: false });
  }

  /** Another step was taken, which may have deleted them: what is to wire goes. */
  forget(): void {
    this.#held = undefined;
    this.#select(NONE);
  }

  #pressed({ id, pixel, ray }: Pointed, desk: Desk): Held {
    return {
      id,
      from: pixel,
      at: pixel,
      dragged: false,
      on: wirableAt(ray, desk),
      before: this.#selected,
    };
  }

  /** A pointer of the press `held`: its drag, its tap, or the press taken away. */
  #pressing(held: Held, input: Pointed, desk: Desk): Held | undefined {
    if (input.phase === "move") return this.#moved(held, input, desk);

    if (input.phase === "cancel") this.#select(held.before, desk);
    else if (!held.dragged && held.on !== undefined)
      this.#select(toggled(held.before, held.on), desk);

    return undefined;
  }

  /** A move of the press, once it left where it was: from a module it selects those it crosses
   * of the kind it started on, from anywhere else it navigates. */
  #moved(held: Held, { pixel, ray }: Pointed, desk: Desk): Held {
    if (!held.dragged && still(held.from, pixel)) return held;

    const { on } = held;

    if (on === undefined) desk.navigate([pixel[0] - held.at[0], pixel[1] - held.at[1]]);
    else {
      const crossed = held.dragged ? this.#selected.ids : [on.id];
      const over = wirableAt(ray, desk);
      const kept = over?.microInverter === on.microInverter;
      const joins = over !== undefined && kept && !crossed.includes(over.id);

      this.#select(
        { ids: joins ? [...crossed, over.id] : crossed, microInverter: on.microInverter },
        desk,
      );
    }

    return { ...held, at: pixel, dragged: true };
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
    this.#shown = this.#showing(chosen, desk);
  }

  #showing({ ids, microInverter }: ToWire, desk: Desk | undefined): Shown {
    if (ids.length === 0) return NOTHING;

    if (!microInverter || desk === undefined) return { toWire: ids };

    return { toWire: ids, toWireKind: "microInverter", toWireModules: modulesUnder(ids, desk) };
  }
}

export const wire = (): ChosenMode => new Wire();
