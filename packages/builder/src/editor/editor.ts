// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import { Clicks } from "./clicks.ts";
import { deskOf } from "./desk.ts";
import { chordOf, KEYS, offers, type Action, type KeyInput } from "./keys.ts";
import type { Opening } from "./opening.ts";
import { Picks } from "./picks.ts";
import { openSession, type Session, type Store, type Unkept } from "./session.ts";
import { isStep, Steps, type Step } from "./steps.ts";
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

export type { Action, Look, Mode, Modifiers, Opening, PointerInput, Store, Unkept, View };

export class Editor {
  readonly #session: Session;
  readonly #picks: Picks;
  readonly #steps: Steps;
  readonly #cameras: Views;
  readonly #published: Published;
  readonly #right = new Button();
  readonly #clicks: Clicks;
  #mode: Mode = "select";
  #modes: readonly Mode[];
  #tool: Tool = select();

  /** An editor on `engine`, its scene loaded from `document`. A stored document the engine does
   * not read throws its refusal's code: nothing is edited over a layout that cannot be shown. */
  constructor({ engine, clock, store, filters, document, canvases, views }: Readonly<Opening>) {
    this.#cameras = new Views({ engine, canvases, now: clock.now, keeping: views });
    this.#picks = new Picks(engine, filters);
    this.#clicks = new Clicks(clock.now);

    if (document !== undefined) {
      const loaded = engine.load(document);

      if ("refused" in loaded) throw new Error(loaded.refused.code);

      this.#picks.answered(loaded);
    }

    this.#modes = builtOf(this.#picks.filter);
    this.#session = openSession({
      engine,
      store,
      now: clock.now,
      changed: () => {
        this.#publish();
      },
    });
    this.#steps = new Steps({ engine, picks: this.#picks, session: this.#session }, (deleted) => {
      // A roof view whose face a step took out is left.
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

  /** Puts the filter named `name` in force: what it cannot pick leaves the selection, and a mode
   * it does not offer for Select. */
  // fallow-ignore-next-line unused-class-member -- the host's call: Home's builder levels choose the filter (#928).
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

  /** What a menu item, a button or a key asks for. One not offered here does nothing. */
  act(action: Action): void {
    if (this.#steps.drag.running || !this.#offers(action)) return;

    this.#picks.close();

    if (action === "alignView") this.#cameras.align();
    else if (action === "save") this.#session.save();
    else if (action === "properties") this.#picks.inspect();
    else this.#taken(action);

    this.#publish();
  }

  /** An action the mode takes for itself, as Edit shape takes Delete for the point it picked;
   * else a step, or a mode chosen. */
  #taken(action: Exclude<Action, "alignView" | "save" | "properties">): void {
    if (this.#tool.act?.(action, this.#desk(this.#cameras.first)) === true) this.#tool.forget?.();
    else if (isStep(action)) this.#step(action);
    else if (action !== "insertPoint") this.#choose(action);
  }

  /** Values typed into the value box, one for each of its fields, taken together. */
  type(values: readonly number[]): void {
    this.#tool.type?.(values, this.#desk(this.#cameras.first));
    this.#publish();
  }

  /** A step from the history, Delete or Duplicate: what the mode held of the last step goes, and
   * a copy is left selected in Move (ADR 31). */
  #step(action: Step): void {
    const taken = this.#steps.take(action);

    this.#tool.forget?.();

    if (taken && action === "duplicate") this.#choose("move");
  }

  /** Whether `action` is offered here: a built mode of the filter, a verb on a selection. */
  #offers(action: Action): boolean {
    if (action === "alignView") return this.#cameras.aligning;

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

  /** Esc takes back the innermost thing (ADR 31): the menu, what the mode holds, the mode, then
   * the roof view. */
  #escape(): boolean {
    if (this.#picks.close() || this.#tool.escape(this.#desk(this.#cameras.first))) return true;

    if (this.#mode === "select") return this.#cameras.leave();

    this.#choose("select");

    return true;
  }

  /** Chooses `mode`, made anew: what the mode before held is gone. */
  #choose(mode: Mode): void {
    const tool = TOOLS[mode];

    if (tool === undefined) return;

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

    this.#picks.menu(ray, pixel, this.#modes, this.#cameras.menu(canvas, ray));
    this.#tool.forget?.();
  }

  #made(): Parts {
    return {
      mode: this.#mode,
      modes: this.#modes,
      camera: this.#cameras.cameraOf(this.#cameras.first),
      cameras: this.#cameras.shown,
      flying: this.#cameras.flying,
      saving: this.#session.shown,
      shown: this.#tool.shown,
      picking: this.#picks.shown,
      grip: GRIPPED.includes(this.#mode)
        ? this.#steps.drag.gripOf(this.#mode, this.#picks.selected, this.#picks.answers)
        : undefined,
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    this.#published.publish(this.#made());
  }
}
