// What the controller holds of picking, ids only, no geometry (ADR 31, #923): filter, selection,
// hover, wall spot, menu and last refusal; every answer passes here, so only live ids are kept.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Answer, Hit, Id, Notice, Ray, Reading, Refused } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import { withBoxed, type Box, type Seen } from "./box.ts";
import { Across, type Reach } from "./across.ts";
import { edits, keptBy, toggled, type Filter, type Mode, type Picked } from "./filter.ts";
import { itemsFor, shownIn, unavailableOf, type Item, type Menu } from "./menu.ts";
import { Known } from "./known.ts";
import { Hover } from "./hover.ts";
import { Made } from "./made.ts";
import { inspectedOf, outlinedIn, readOf, spotsOf } from "./picking.ts";
import type { Engines, Inspected, Outline, Picking } from "./picking.ts";

export class Picks {
  readonly #engine: Engines;
  readonly #filters: readonly Filter[];
  #filter: Filter;
  #selection: readonly Picked[] = [];
  readonly #hover = new Hover();
  /** A click picks across the host's levels (`pickAcross`); without them a filter gates it. */
  readonly across: Across = new Across((id) => this.#known.elementOf(id));
  #selected: Outline["selected"] = [];
  #inspected: readonly Inspected[] = [];
  #reading: Reading | undefined;
  /** The inspector is a bottom sheet: the menu offers Properties. */
  sheeted = () => false;
  #menu: Menu | undefined;
  #spot: Hit | undefined;
  #properties: readonly Id[] | undefined;
  #refused: Notice | undefined;
  #red: readonly Id[] = [];
  readonly #ghost = new Made();
  #warnings: readonly Notice[] = [];
  readonly #known: Known;
  /** How many answers came: the selection's place is read again after one. */
  #answers = 0;
  #shown: Picking;

  pickAcross = (reach: Reach): void => {
    this.across.within(reach);
  };

  /** What the engine reads of `ids` and of what their labels name; none for none, or refused. */
  read(ids: readonly Id[]): Reading | undefined {
    return readOf(this.#engine, ids);
  }

  constructor(engine: Engines, filters: readonly [Filter, ...Filter[]]) {
    this.#engine = engine;
    this.#known = new Known(engine);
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
    this.#spot = undefined;
    this.#hover.away();
    this.#menu = undefined;
    this.#select(this.#selection.filter(({ kind }) => filter.pickable.includes(kind)));
  }

  /** A left click along `ray` selects what it strikes, or `adding` toggles it; answers it. */
  click(ray: Ray, adding: boolean): Picked | undefined {
    const picked = this.#pick(ray, adding);

    if (!adding) {
      this.#select(picked === undefined ? [] : [picked]);
      this.across.land(this.#filter, picked);
    } else if (picked !== undefined) this.#select(toggled(this.#selection, picked));

    return picked;
  }

  /** A right click along `ray` at `at`: selects what it is on unless it or its rack field is
   * selected, keeps a wall's spot, and opens the menu of the verbs `modes` offer, then `more`. */
  menu(ray: Ray, at: Pixel, modes: () => readonly Mode[], more: () => readonly Item[]): void {
    const hit = this.#struck(ray);
    const picked = hit && this.across.pick(this.#filter, hit, false);

    if (!keptBy(this.#selection, picked, hit)) {
      this.#select(picked === undefined ? [] : [picked]);
      this.across.land(this.#filter, picked);
    }

    const { pickable } = this.#filter;
    const all = [...itemsFor(this.#selection, modes(), pickable, this.#known.partless), ...more()];
    const items = shownIn(this.#filter, all, this.sheeted());
    this.#spot = hit;
    this.#menu = items.length > 0 ? { at, items, about: true } : undefined;

    // Where Ertrag has no menu, a sheet is pulled up in its place.
    if (items.length > 0 && !edits(this.#filter)) this.inspect();
    else this.#changed();
  }

  /** Opens the menu of a mode's own `items` at `at`: the selection stays. */
  open(at: Pixel, items: readonly Item[], about = false): void {
    this.#menu = { at, items, ...(about && { about }) };
    this.#changed();
  }

  /** A list row's object, or none: outlined faintly. */
  hovering(picked: Picked | undefined): void {
    if (this.#hover.over(this.#engine, picked, false, [0, 0])) this.#changed();
  }

  /** A mouse or pen over `ray`, or gone: what it would pick is outlined faintly. */
  hover(ray: Ray | undefined, at: Pixel): void {
    const hit = ray && this.#struck(ray);
    const picked = hit && this.across.pick(this.#filter, hit, false);
    const elsewhere = picked !== undefined && this.across.other(this.#filter, picked) !== undefined;

    if (this.#hover.over(this.#engine, picked, elsewhere, at)) this.#changed();
  }

  /** A box let go: what is wholly in it is added to the selection. */
  box(box: Box, seen: Seen): void {
    const kind = this.across.boxed(this.#filter);
    const ids = kind === undefined ? [] : this.#known.ofKind(kind);

    this.#spot = undefined;
    this.#select(withBoxed(this.#engine, [kind, ids], this.#selection, [box, seen]));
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

  /** The read that outlines the selection: another object after each pick and answer. */
  get reading(): Reading | undefined {
    return this.#reading;
  }

  get selected(): readonly Id[] {
    return this.#shown.selection;
  }

  /** The scene's elements, as the engine lists them. */
  get known(): Known {
    return this.#known;
  }

  /** The selection, each with its kind. */
  get picked(): readonly Picked[] {
    return this.#selection;
  }

  take(picked: readonly Picked[]): void {
    this.#select(picked);
  }

  get answers(): number {
    return this.#answers;
  }

  /** What a step answered: its warnings or why it was refused, its ids red. An answer forgets the
   * wall spot and drops what it deleted from the selection. Answers whether the step was taken. */
  answered(result: Answer | Refused): result is Answer {
    if (!this.#noted(result)) return false;

    this.#settled(result);

    return true;
  }

  /** A drag's begin or preview: noted as a step is, but nothing is read, as the engine refuses
   * reads during a drag. Answers whether the engine took it. */
  previewed(result: Answer | Refused): result is Answer {
    if (!this.#noted(result)) return false;

    this.#ghost.shown(result);
    this.#known.previewed();
    this.#changed();

    return true;
  }

  /** The drag ended. Committed, the last refusal stays shown with its ids red but what the drag
   * made, now laid; cancelled, the scene is as before and so is what shows. */
  ended(result: Answer | Refused, cancelled: boolean): void {
    const made = this.#ghost.ended();

    if ("refused" in result) return;

    this.#answers += 1;
    this.#red = this.#red.filter((id) => !made.has(id));

    if (cancelled) [this.#refused, this.#red, this.#warnings] = [undefined, [], []];

    this.#settled(result);
  }

  /** Notes an answer's warnings or a refusal; answers whether it is an answer. */
  #noted(result: Answer | Refused): result is Answer {
    this.#answers += 1;
    this.#warnings = "refused" in result ? [] : result.warnings;
    this.#refused = "refused" in result ? result.refused : undefined;
    const ids = this.#refused?.ids ?? [];

    this.#red = [...this.#known.meshesOf(ids), ...("refused" in result ? this.#ghost.ids : [])];

    if ("refused" in result) this.#changed();

    return !("refused" in result);
  }

  /** An answer outside a drag: learnt, and what it deleted dropped. */
  #settled(result: Answer): void {
    this.#known.changed();
    this.#spot = undefined;
    this.#forget(result.deleted);
    this.#select(this.#selection.filter(({ id }) => !result.deleted.includes(id)));
  }

  /** Drops `deleted` from what is hovered and what the inspector shows. */
  #forget(deleted: readonly Id[]): void {
    this.#hover.away(deleted);

    this.#properties = this.#properties?.filter((id) => !deleted.includes(id));
  }

  #struck(ray: Ray): Hit | undefined {
    const hit = this.#engine.pick(ray);

    return this.#known.shown(hit instanceof Object && !("refused" in hit) ? hit : undefined);
  }

  /** What a click along `ray` picks; it forgets the wall spot and closes the menu. */
  #pick(ray: Ray, adding: boolean): Picked | undefined {
    const hit = this.#struck(ray);

    this.#spot = undefined;
    this.#menu = undefined;

    return hit && this.across.pick(this.#filter, hit, adding);
  }

  /** Selects `selection`: one read outlines it and gives the inspector its values. */
  #select(selection: readonly Picked[]): void {
    const ids = selection.map(({ id }) => id);
    const reading = readOf(this.#engine, ids);

    [this.#selection, this.#reading] = [selection, reading];
    this.#selected = outlinedIn(reading, ids);
    this.#inspected = inspectedOf(selection, reading, (id) => this.#known.elementOf(id));
    this.#changed();
  }

  #made(): Picking {
    return {
      filter: this.#filter.name,
      selection: this.#selection.map(({ id }) => id),
      outline: { selected: this.#selected, hovered: this.#hover.outline },
      inspected: this.#inspected,
      warnings: this.#warnings,
      ...this.#known.looked(this.#red),
      unavailable: unavailableOf(this.#selection, this.#filter, this.#known.partless),
      ...(this.#menu !== undefined && { menu: this.#menu }),
      ...(this.#hover.chip !== undefined && { hover: this.#hover.chip }),
      ...spotsOf(this.#spot),
      ...(this.#properties !== undefined && { properties: this.#properties }),
      ...(this.#refused !== undefined && { refused: this.#refused }),
    };
  }

  #changed(): void {
    this.#shown = this.#made();
  }
}
