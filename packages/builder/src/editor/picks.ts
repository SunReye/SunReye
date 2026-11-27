// What the controller holds of picking (ADR 31, #923): the filter in force, the selection, the
// hovered object, the wall spot, the menu and the last refusal. Every edit's answer passes
// through here, so the selection keeps only ids that still exist. Ids only: no geometry is kept.
import type { Answer, Engine, Hit, Id, Notice, Ray, Refused, WallSpot } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import { boxed, type Box, type Seen } from "./box.ts";
import { boxedKind, pickedBy, type Filter, type Mode, type Picked } from "./filter.ts";
import { itemsFor, type Item, type Menu } from "./menu.ts";
import { Known } from "./known.ts";

/** The meshes outlined over the model, by element id. */
export interface Outline {
  readonly selected: readonly Id[];
  /** Faintly, under a mouse or pen. */
  readonly hovered: readonly Id[];
}

/** What picking shows. */
export interface Picking {
  /** The name of the filter in force. */
  readonly filter: string;
  readonly selection: readonly Id[];
  readonly outline: Outline;
  readonly menu?: Menu;
  /** Where the last right click struck a wall, until an edit, an undo or another pick. */
  readonly wallSpot?: WallSpot;
  /** What Properties asked the inspector to show. */
  readonly properties?: readonly Id[];
  /** Why the last step was refused, until the next. */
  readonly refused?: Notice;
  /** The meshes the refusal's ids are drawn with, drawn red. */
  readonly red: readonly Id[];
  /** The last step's warnings. */
  readonly warnings: readonly Notice[];
}

/** What picking asks of the engine. */
export type Engines = Pick<Engine, "pick" | "read">;

const byId = (a: Id, b: Id): number => a - b;

export class Picks {
  readonly #engine: Engines;
  readonly #filters: readonly Filter[];
  #filter: Filter;
  #selection: readonly Picked[] = [];
  #hovered: Id | undefined;
  #outline: Outline = { selected: [], hovered: [] };
  #menu: Menu | undefined;
  #wallSpot: WallSpot | undefined;
  #properties: readonly Id[] | undefined;
  #refused: Notice | undefined;
  #red: readonly Id[] = [];
  #warnings: readonly Notice[] = [];
  readonly #known = new Known();
  /** How many answers came: the selection's place is read again after one. */
  #answers = 0;
  #shown: Picking;

  constructor(engine: Engines, filters: readonly [Filter, ...Filter[]]) {
    this.#engine = engine;
    this.#filters = filters;
    [this.#filter] = filters;
    this.#shown = this.#made();
  }

  get filter(): Filter {
    return this.#filter;
  }

  /** What it shows now: another object whenever that changes. */
  get shown(): Picking {
    return this.#shown;
  }

  /** Chooses the filter named `name`: what it cannot pick leaves the selection. */
  choose(name: string): void {
    const filter = this.#filters.find((each) => each.name === name);

    if (filter === undefined) throw new RangeError(`no filter ${name}`);

    this.#filter = filter;
    this.#wallSpot = undefined;
    this.#hovered = undefined;
    this.#outline = { ...this.#outline, hovered: [] };
    this.#menu = undefined;
    this.#select(this.#selection.filter(({ kind }) => filter.pickable.includes(kind)));
  }

  /** A left click along `ray` selects what it strikes, or `adding` toggles it; answers it. */
  click(ray: Ray, adding: boolean): Picked | undefined {
    const picked = this.#pick(ray);

    if (!adding) this.#select(picked === undefined ? [] : [picked]);
    else if (picked !== undefined) this.#select(this.#toggled(picked));

    return picked;
  }

  /** A right click along `ray` at `at`: selects what it is on unless selected, keeps a wall's
   * spot, and opens the menu of the verbs `modes` offer, then `more`, where any are. */
  menu(ray: Ray, at: Pixel, modes: readonly Mode[], more: readonly Item[] = []): void {
    const hit = this.#struck(ray);
    const picked = hit && pickedBy(this.#filter, hit);

    if (picked === undefined || !this.#selection.some(({ id }) => id === picked.id))
      this.#select(picked === undefined ? [] : [picked]);

    const items = [...itemsFor(this.#selection, modes), ...more];
    this.#wallSpot = hit?.wallSpot;
    this.#menu = items.length > 0 ? { at, items } : undefined;
    this.#changed();
  }

  /** A mouse or pen over `ray`, or gone: what it would pick is outlined faintly. */
  hover(ray: Ray | undefined): void {
    const hit = ray && this.#struck(ray);
    const id = hit && pickedBy(this.#filter, hit)?.id;

    if (id === this.#hovered) return;

    this.#hovered = id;
    this.#outline = { ...this.#outline, hovered: this.#meshesOf(id === undefined ? [] : [id]) };
    this.#changed();
  }

  /** A box let go: what is wholly in it is added to the selection. */
  box(box: Box, seen: Seen): void {
    const kind = boxedKind(this.#filter);
    const ids = kind === undefined ? [] : this.#known.boxable(kind);
    const kept = this.#selection;

    const added = boxed(this.#engine, ids, box, seen).flatMap((id): Picked[] =>
      kind === undefined || kept.some((each) => each.id === id) ? [] : [{ id, kind }],
    );

    this.#wallSpot = undefined;
    this.#select([...kept, ...added]);
  }

  /** Closes the menu; false where none is open. */
  close(): boolean {
    if (this.#menu === undefined) return false;

    this.#menu = undefined;
    this.#changed();

    return true;
  }

  /** Properties: the selection, for the inspector. */
  inspect(): void {
    this.#menu = undefined;
    this.#properties = this.#selection.map(({ id }) => id);
    this.#changed();
  }

  /** The selected ids. */
  get selected(): readonly Id[] {
    return this.#shown.selection;
  }

  /** How many answers came. */
  get answers(): number {
    return this.#answers;
  }

  /** What a step answered: its warnings or why it was refused, its ids red. An answer forgets the
   * wall spot and drops what it deleted from the selection. Answers whether the step was taken. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  answered(result: Answer | Refused): result is Answer {
    if (!this.#noted(result)) return false;

    this.#settled(result);

    return true;
  }

  /** Before a drag: what a refusal during it would draw red, read while reads answer. */
  prepare(): void {
    this.#known.prepare(this.#engine);
  }

  /** A drag's begin or preview: noted as a step is, but nothing is read, as the engine refuses
   * reads during a drag. Answers whether the engine took it. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  previewed(result: Answer | Refused): result is Answer {
    if (!this.#noted(result)) return false;

    this.#known.learn(result);
    this.#changed();

    return true;
  }

  /** The drag ended. Committed, the last refusal stays shown with its ids red; cancelled, the scene
   * is as before and so is what shows. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  ended(result: Answer | Refused, cancelled: boolean): void {
    this.#known.ended();

    if ("refused" in result) return;

    this.#answers += 1;

    if (cancelled) [this.#refused, this.#red, this.#warnings] = [undefined, [], []];

    this.#settled(result);
  }

  /** Notes an answer's warnings or a refusal; answers whether it is an answer. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  #noted(result: Answer | Refused): result is Answer {
    this.#answers += 1;
    this.#warnings = "refused" in result ? [] : result.warnings;
    this.#refused = "refused" in result ? result.refused : undefined;
    const ids = this.#refused?.ids ?? [];

    // Read before a drag during one, now outside one.
    this.#red = this.#known.meshesOf(ids) ?? this.#meshesOf(ids);

    if ("refused" in result) this.#changed();

    return !("refused" in result);
  }

  /** An answer outside a drag: learnt, and what it deleted dropped. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  #settled(result: Answer): void {
    this.#known.learn(result);
    this.#wallSpot = undefined;
    this.#forget(result.deleted);
    this.#select(this.#selection.filter(({ id }) => !result.deleted.includes(id)));
  }

  /** Drops `deleted` from what is hovered and what the inspector shows. */
  #forget(deleted: readonly Id[]): void {
    if (this.#hovered !== undefined && deleted.includes(this.#hovered)) {
      this.#hovered = undefined;
      this.#outline = { ...this.#outline, hovered: [] };
    }

    this.#properties = this.#properties?.filter((id) => !deleted.includes(id));
  }

  #struck(ray: Ray): Hit | undefined {
    const hit = this.#engine.pick(ray);

    return hit instanceof Object && !("refused" in hit) ? hit : undefined;
  }

  /** What a click along `ray` picks; it forgets the wall spot and closes the menu. */
  #pick(ray: Ray): Picked | undefined {
    const hit = this.#struck(ray);

    this.#wallSpot = undefined;
    this.#menu = undefined;

    return hit && pickedBy(this.#filter, hit);
  }

  #toggled(picked: Picked): readonly Picked[] {
    const without = this.#selection.filter(({ id }) => id !== picked.id);

    return without.length < this.#selection.length ? without : [...this.#selection, picked];
  }

  #select(selection: readonly Picked[]): void {
    this.#selection = selection;
    this.#outline = { ...this.#outline, selected: this.#meshesOf(selection.map(({ id }) => id)) };
    this.#changed();
  }

  /** The ids of the meshes `ids` are drawn with. */
  #meshesOf(ids: readonly Id[]): readonly Id[] {
    if (ids.length === 0) return [];

    const reading = this.#engine.read(ids);

    return "refused" in reading ? [] : [...reading.meshes.keys()].toSorted(byId);
  }

  #made(): Picking {
    return {
      filter: this.#filter.name,
      selection: this.#selection.map(({ id }) => id),
      outline: this.#outline,
      warnings: this.#warnings,
      red: this.#red,
      ...(this.#menu !== undefined && { menu: this.#menu }),
      ...(this.#wallSpot !== undefined && { wallSpot: this.#wallSpot }),
      ...(this.#properties !== undefined && { properties: this.#properties }),
      ...(this.#refused !== undefined && { refused: this.#refused }),
    };
  }

  #changed(): void {
    this.#shown = this.#made();
  }
}
