// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import { Clicks } from "./clicks.ts";
import { deskOf } from "./desk.ts";
import { chordOf, KEYS, offers, type Action, type KeyInput, type Taken } from "./keys.ts";
import type { Opening } from "./opening.ts";
import { Picks } from "./picks.ts";
import { isStep, Steps } from "./steps.ts";
import { isSurfaced, Surfaces, type Entry, type Store, type Unkept } from "./surfaces.ts";
import {
  builtOf,
  ENTERING,
  GRIPPED,
  Button,
  select,
  TOOLS,
  type Desk,
  type Mode,
  type Modifiers,
  type PointerInput,
  type Pointed,
  type Tool,
} from "./tools.ts";
import { Published, type Parts, type View } from "./view.ts";
import { Views, type Asked, type Canvas, type Look, type WheelInput } from "./views.ts";

export type { Action, Entry, Look, Mode, Modifiers, Opening, PointerInput, Store, Unkept, View };

export class Editor {
  readonly #surfaces: Surfaces;
  readonly #picks: Picks;
  readonly #steps: Steps;
  readonly #cameras: Views;
  readonly #published: Published;
  readonly #right = new Button();
  readonly #clicks: Clicks;
  #mode: Mode = "select";
  #modes: readonly Mode[];
  #tool: Tool = select();

  /** An editor on `engine` and `document`: one the engine does not read throws its refusal. */
  constructor({ engine, clock, filters, canvases, views, ...opening }: Readonly<Opening>) {
    this.#cameras = new Views({ engine, canvases, now: clock.now, keeping: views });
    this.#picks = new Picks(engine, filters);
    this.#clicks = new Clicks(clock.now);
    this.#surfaces = new Surfaces({
      ...opening,
      ...clock,
      engine,
      picks: this.#picks,
      root: filters[0].name,
      changed: () => {
        this.#publish();
      },
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- typed arrays.
      stepped: (result) => this.#steps.stepped(result),
      inForce: (name) => {
        // oxlint-disable-next-line unicorn/no-array-callback-reference -- the editor's own filter.
        this.filter(name);
      },
    });
    this.#modes = builtOf(this.#picks.filter);
    const reached = { engine, picks: this.#picks, session: this.#surfaces.session };
    this.#steps = new Steps(reached, (deleted) => {
      this.#cameras.leave((face) => deleted.includes(face));
    });
    this.#published = new Published(this.#made());
  }

  /** The view state now. */
  get view(): View {
    return this.#published.view;
  }

  /** Tells `listener` each new view state; the answer stops it. */
  subscribe(listener: (view: View) => void): () => void {
    return this.#published.subscribe(listener);
  }

  /** Canvas `name`'s size, the first's where none is named: screen distances are judged on it. */
  canvas(canvas: Canvas, name = this.#cameras.first): void {
    this.#cameras.resize(name, canvas);
  }

  /** Switches canvas `name`, the first by default, between cameras, or flies it to a preset. */
  look(asked: Asked, name = this.#cameras.first): void {
    this.#cameras.look(name, asked);
    this.#publish();
  }

  /** A frame the host draws while a camera flies: the flights play to the clock's now. */
  tick(): void {
    this.#cameras.tick();
    this.#publish();
  }

  /** Puts filter `name` in force: what it cannot pick is unselected, a mode it lacks Select's. */
  filter(name: string): void {
    // A drag runs until it is committed or cancelled.
    if (this.#steps.drag.running) return;

    this.#picks.choose(name);
    this.#tool.forget?.();
    this.#modes = builtOf(this.#picks.filter);
    this.#cameras.filtered(this.#picks.filter);

    if (!this.#modes.includes(this.#mode)) this.#choose("select");

    this.#publish();
  }

  pointer(input: Readonly<PointerInput>): void {
    const canvas = input.canvas ?? this.#cameras.first;
    const pixel = this.#cameras.pixelOf(canvas, input.ray);

    if (pixel === undefined) return;

    const pointed = { ...input, pixel };
    const hands = this.#cameras.pointer(canvas, pointed);

    if (hands.dropped !== undefined)
      this.#tool.pointer({ ...pointed, id: hands.dropped, phase: "cancel" }, this.#desk(canvas));

    if (hands.taken) this.#picks.close();
    else if (input.button === 2) this.#menu(pointed, canvas);
    else {
      if (input.phase === "down") this.#picks.close();

      this.#tool.pointer(pointed, this.#desk(canvas));

      if (this.#clicks.doubled(pointed, this.#steps.drag.running)) this.#entered();
    }

    this.#publish();
  }

  /** The wheel or a trackpad's pinch: zooms to the cursor. */
  wheel(input: Readonly<WheelInput>): void {
    this.#cameras.wheel(input);
    this.#publish();
  }

  /** Answers whether it took the key: one it has no use for or does not offer is the browser's. */
  key(input: Readonly<KeyInput>): boolean {
    // Space held pans: a left drag navigates until it is let go.
    if (this.#cameras.space(chordOf(input), true)) return true;

    const asked = KEYS.get(chordOf(input));

    if (asked === undefined) return false;

    if (asked === "back") {
      const taken = this.#escape();

      this.#publish();

      return taken;
    }

    // During a drag every action is refused, and none is the browser's.
    if (this.#steps.drag.running) return true;

    if (!this.#offers(asked)) return false;

    this.act(asked);

    return true;
  }

  keyUp({ key }: Readonly<KeyInput>): void {
    this.#cameras.space(key, false);
  }

  /** What a menu item, `chosen` from the menu, a button or a key asks for. One not offered here
   * does nothing. */
  act(action: Action, chosen?: "menu"): void {
    if (this.#steps.drag.running || !this.#offers(action)) return;

    this.#picks.close();

    if (action === "alignView") this.#cameras.align();
    else if (isSurfaced(action)) this.#choose(this.#surfaces.act(action, chosen === "menu"));
    else this.#taken(action);

    this.#publish();
  }

  /** A value entered in the inspector: an element's number, one undo step, or its foot's day. */
  enter(entry: Entry): void {
    if (this.#steps.drag.running) return;

    this.#surfaces.enter(entry);
    this.#publish();
  }

  /** Values typed into the value box, one for each of its fields, taken together. */
  type(values: readonly number[]): void {
    this.#tool.type?.(values, this.#desk(this.#cameras.first));
    this.#publish();
  }

  /** An action the mode takes for itself; else a step, Undo, redo, Delete or Duplicate, after
   * which the mode forgets and a copy is selected in Move (ADR 31); else a mode chosen. */
  #taken(action: Taken): void {
    if (this.#tool.act?.(action, this.#desk(this.#cameras.first)) === true) this.#tool.forget?.();
    else if (!isStep(action)) this.#choose(action === "insertPoint" ? undefined : action);
    else if (this.#steps.take(action) && action === "duplicate") this.#choose("move");
    else this.#tool.forget?.();
  }

  /** Whether `action` is offered here: by the cameras, the surfaces or the filter's modes. */
  #offers(action: Action): boolean {
    if (action === "alignView") return this.#cameras.aligning;

    if (isSurfaced(action)) return this.#surfaces.offers(action);

    return offers(action, this.#modes, this.#picks);
  }

  /** A double click on an object, no press that drags a handle, enters Edit shape (ADR 31). */
  #entered(): void {
    if (ENTERING.includes(this.#mode) && this.#picks.selected.length > 0) this.act("editShape");
  }

  /** What a mode reaches of the editor, on canvas `name`. */
  #desk(name: string): Desk {
    return deskOf(name, {
      cameras: this.#cameras,
      picks: this.#picks,
      drag: this.#steps.drag,
      published: this.#published,
      edit: (operation) => this.#steps.edit(operation),
    });
  }

  /** Esc takes back the innermost (ADR 31): menu, what the mode holds, mode, roof view. */
  #escape(): boolean {
    if (this.#picks.close() || this.#tool.escape(this.#desk(this.#cameras.first))) return true;

    if (this.#mode === "select") return this.#cameras.leave();

    this.#choose("select");

    return true;
  }

  /** Chooses `mode`, made anew: what the mode before held is gone. */
  #choose(mode: Mode | undefined): void {
    const tool = mode === undefined ? undefined : TOOLS[mode];

    if (mode === undefined || tool === undefined) return;

    this.#mode = mode;
    this.#tool = tool();
  }

  /** The right button let go where it was pressed opens the menu: what the mode held goes. */
  #menu(pointed: Readonly<Pointed>, canvas: string): void {
    const { ray, pixel } = pointed;

    if (this.#steps.drag.running || !this.#right.clicked(pointed)) return;

    const own = this.#tool.context?.(pointed, this.#desk(canvas));

    if (own !== undefined) {
      this.#picks.open(pixel, own);

      return;
    }

    const more = [...this.#surfaces.menu(ray), ...this.#cameras.menu(canvas, ray)];

    this.#picks.menu(ray, pixel, this.#modes, more);
    this.#tool.forget?.();
  }

  #made(): Parts {
    return {
      mode: this.#mode,
      modes: this.#modes,
      camera: this.#cameras.cameraOf(this.#cameras.first),
      cameras: this.#cameras.shown,
      flying: this.#cameras.flying,
      saving: this.#surfaces.shown,
      shown: this.#tool.shown,
      picking: this.#picks.shown,
      grip: this.#steps.drag.gripOf(this.#mode, GRIPPED.includes(this.#mode)),
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    this.#published.publish(this.#made());
  }
}
