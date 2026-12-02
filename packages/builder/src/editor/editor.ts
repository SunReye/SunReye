// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import { assembled, deskOf, offered, type TimeAsked, type Workings } from "./assembly.ts";
import { following, type Following, type Handle } from "./followed.ts";
import {
  chordOf,
  isStep,
  isToggle,
  isWireAction,
  KEYS,
  type Action,
  type KeyInput,
  type Taken,
  type WireAction,
} from "./keys.ts";
import type { ChosenMode, Desk, Modifiers, PointerInput } from "./mode.ts";
import { builtOf, GRIPPED, isMode, MODES } from "./modes.ts";
import type { Opening, Timed } from "./opening.ts";
import { Pointing } from "./pointing.ts";
import { isSurfaced, type Entry, type Store, type Unkept } from "./surfaces.ts";
import { Published, type Parts, type View } from "./view.ts";
import type { Asked, Canvas, Look, WheelInput } from "./views.ts";

export type { Action, Entry, Look, Modifiers, Opening, PointerInput, Store, Timed, Unkept, View };

/** The year's run the page's results take (ADR 37). */
export type Run = Parameters<Handle["run"]>[0];

export class Editor {
  readonly #parts: Workings;
  readonly #published: Published;
  readonly #pointing: Pointing;
  readonly #results: Following["results"];
  #mode: View["mode"] = "select";
  #modes: View["modes"];
  #chosen: ChosenMode = MODES.select();

  /** An editor on `engine` and `document`: one the engine does not read throws its refusal. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the results' compiled WASM and Workers.
  constructor(opening: Readonly<Opening>) {
    const followed = following(opening);

    this.#results = followed.results;
    this.#parts = assembled(followed.opening, {
      results: followed.results,
      mode: () => this.#mode,
      chosen: () => this.#chosen,
      modes: () => this.#modes,
      choose: (mode) => {
        this.#choose(mode);
      },
      enter: () => {
        if (this.#parts.picks.selected.length > 0) this.act("editShape");
      },
      changed: () => {
        this.#publish();
      },
      inForce: (name) => {
        // oxlint-disable-next-line unicorn/no-array-callback-reference -- the editor's own filter.
        this.filter(name);
      },
    });
    this.#modes = builtOf(this.#parts.picks.filter);
    this.#pointing = new Pointing(this.#parts, (name) => this.#desk(name));
    this.#published = new Published(this.#made());
    this.#results?.listen(() => {
      this.#publish();
    });
  }

  get view(): View {
    return this.#published.view;
  }

  /** Tells `listener` each new view state; the answer stops it. */
  subscribe(listener: (view: View) => void): () => void {
    return this.#published.subscribe(listener);
  }

  /** The page's results, where the host runs them: it hands them their run and ends them. */
  get results(): Handle | undefined {
    return this.#results;
  }

  /** The time slider (ADR 35): a day and a time picked, Tag or Jahr played, or the play stopped. */
  time(asked: TimeAsked): void {
    this.#parts.time.ask(asked);
    this.#publish();
  }

  /** Canvas `name`'s size, the first's where none is named: screen distances are judged on it. */
  canvas(canvas: Canvas, name = this.#parts.views.first): void {
    this.#parts.views.resize(name, canvas);
    this.#publish();
  }

  /** Switches canvas `name`, the first by default, between cameras, or flies it to a preset. */
  look(asked: Asked, name = this.#parts.views.first): void {
    this.#parts.views.look(name, asked);
    this.#publish();
  }

  /** A frame the host draws while a camera flies: the flights play to the clock's now. */
  tick(): void {
    this.#parts.views.tick();
    this.#parts.time.tick();
    this.#pointing.held();
    this.#publish();
  }

  /** Puts filter `name` in force: what it cannot pick is unselected, a mode it lacks Select's. */
  filter(name: string): void {
    // A drag runs until it is committed or cancelled.
    if (this.#parts.drag.running) return;

    this.#parts.picks.choose(name);
    this.#chosen.forget?.();
    this.#modes = builtOf(this.#parts.picks.filter);
    this.#parts.views.filtered(this.#parts.picks.filter);

    if (!this.#modes.includes(this.#mode)) this.#choose("select");

    this.#publish();
  }

  pointer(input: Readonly<PointerInput>): void {
    this.#parts.time.stop();
    this.#pointing.pointer(input);
    this.#publish();
  }

  /** The wheel or a trackpad's pinch: zooms to the cursor. */
  wheel(input: Readonly<WheelInput>): void {
    this.#parts.time.stop();
    this.#parts.views.wheel(input);
    this.#publish();
  }

  /** Answers whether it took the key: one it has no use for or does not offer is the browser's. */
  key(input: Readonly<KeyInput>): boolean {
    this.#parts.time.stop();

    // Space held pans: a left drag navigates until it is let go.
    if (this.#parts.views.space(chordOf(input), true)) return true;

    const asked = KEYS.get(chordOf(input));

    if (asked === undefined) return false;

    if (asked === "back") {
      this.#pointing.off();

      const taken = this.#escape();

      this.#publish();

      return taken;
    }

    // During a drag every action is refused, and none is the browser's.
    if (this.#parts.drag.running) return true;

    if (!this.#offers(asked)) return false;

    this.act(asked);

    return true;
  }

  keyUp({ key }: Readonly<KeyInput>): void {
    this.#parts.views.space(key, false);
  }

  /** What a menu item, `chosen` from the menu, a button or a key asks for. One not offered here
   * does nothing. */
  act(action: Action, chosen?: "menu"): void {
    if (this.#parts.drag.running || !this.#offers(action)) return;

    const menu = chosen === "menu" ? this.#parts.picks.shown.menu : undefined;

    this.#parts.time.stop();
    this.#parts.picks.close();

    if (isToggle(action)) this.#pointing.toggle(action);
    else if (action === "alignView") this.#parts.views.align();
    else if (isSurfaced(action)) this.#choose(this.#parts.surfaces.act(action, menu));
    else if (isWireAction(action)) this.#wire(action);
    else this.#taken(action);

    this.#publish();
  }

  /** A value entered in the inspector: an element's number, one undo step, or its foot's day. */
  enter(entry: Entry): void {
    if (this.#parts.drag.running) return;

    this.#parts.time.stop();
    this.#parts.surfaces.enter(entry);
    this.#publish();
  }

  /** A row of the inspector's list clicked: its object selected as a click on it would, a roof
   * face's roof view opened. */
  select(id: View["selection"][number]): void {
    if (this.#parts.drag.running) return;

    const { views, surfaces, time } = this.#parts;

    time.stop();

    // A string's row picks it, and enters Wire where the filter offers it.
    if (surfaces.listing.stringing.pick(id)) this.#wire();
    else if (surfaces.listing.select(id)?.kind === "face") views.roof(views.first, id);

    this.#publish();
  }

  /** Values typed into the value box, one for each of its fields, taken together. */
  type(values: readonly number[]): void {
    this.#chosen.type?.(values, this.#desk(this.#parts.views.first));
    this.#publish();
  }

  /** An action the mode takes itself, and forgets what it held of; else a step, Undo, redo, Delete,
   * Copy, or Duplicate or paste, after which a copy is selected in Move (ADR 31) and else the mode
   * forgets; else a mode chosen. */
  #taken(action: Taken): void {
    if (this.#chosen.act?.(action, this.#desk(this.#parts.views.first)) === true) return;

    if (!isStep(action)) this.#choose(isMode(action) ? action : undefined);
    else if (this.#parts.steps.take(action) && (action === "duplicate" || action === "paste"))
      this.#choose("move");
    else this.#chosen.forget?.();
  }

  /** Enters Wire where the editor is in another mode, and has it take `action`. */
  #wire(action?: WireAction): void {
    if (!this.#modes.includes("wire")) return;

    if (this.#mode !== "wire") this.#choose("wire");

    if (action !== undefined) this.#chosen.act?.(action, this.#desk(this.#parts.views.first));
  }

  /** Whether `action` is offered here: by the cameras, the surfaces or the filter's modes. */
  #offers(action: Action): boolean {
    return offered(action, this.#modes, this.#parts);
  }

  #desk(name: string): Desk {
    return deskOf(name, this.#parts, this.#published);
  }

  /** Esc takes back the innermost (ADR 31): menu, what the mode holds, mode, roof view. */
  #escape(): boolean {
    if (this.#parts.picks.close() || this.#chosen.escape(this.#desk(this.#parts.views.first)))
      return true;

    if (this.#mode === "select") return this.#parts.views.leave();

    this.#choose("select");

    return true;
  }

  /** Chooses `mode`, made anew: what the mode before held is gone. */
  #choose(mode: View["mode"] | undefined): void {
    const made = mode === undefined ? undefined : MODES[mode];

    if (mode === undefined || made === undefined) return;

    this.#mode = mode;
    this.#chosen = made();
    this.#pointing.off();
  }

  #made(): Parts {
    return {
      mode: this.#mode,
      modes: this.#modes,
      camera: this.#parts.views.cameraOf(this.#parts.views.first),
      cameras: this.#parts.views.shown,
      flying: this.#parts.views.flying,
      saving: this.#parts.surfaces.shown,
      presses: this.#pointing.shown,
      shown: this.#chosen.shown,
      picking: this.#parts.year.picking(this.#parts.picks.shown),
      grip: this.#parts.drag.gripOf(this.#mode, GRIPPED.includes(this.#mode)),
      labels: this.#parts.labels.shown,
      results: this.#results?.state,
      time: this.#parts.time.shown,
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    this.#published.publish(this.#made());
  }
}
