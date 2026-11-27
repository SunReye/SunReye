// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import type { Answer, Engine, Operation, Refused } from "@sunreye/scene";
import { deskOf } from "./desk.ts";
import { Drag } from "./drag.ts";
import { chordOf, KEYS, type Action, type KeyInput } from "./keys.ts";
import type { Opening } from "./opening.ts";
import { Picks } from "./picks.ts";
import { isSurfaced, Surfaces, type Entry, type Store, type Unkept } from "./surfaces.ts";
import {
  builtOf,
  GRIPPED,
  RightButton,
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
  readonly #engine: Readonly<Engine>;
  readonly #surfaces: Surfaces;
  readonly #picks: Picks;
  readonly #drag: Drag;
  readonly #cameras: Views;
  readonly #published: Published;
  readonly #right = new RightButton();
  #mode: Mode = "select";
  #modes: readonly Mode[];
  #tool: Tool = select();

  /** An editor on `engine`, its scene loaded from `document`. A stored document the engine does
   * not read throws its refusal's code: nothing is edited over a layout that cannot be shown. */
  constructor({ engine, clock, filters, canvases, views, ...opening }: Readonly<Opening>) {
    this.#engine = engine;
    this.#cameras = new Views({ engine, canvases, now: clock.now, keeping: views });
    this.#picks = new Picks(engine, filters);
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
      stepped: (result) => this.#stepped(result),
      inForce: (name) => {
        // oxlint-disable-next-line unicorn/no-array-callback-reference -- the editor's own filter.
        this.filter(name);
      },
    });
    this.#modes = builtOf(this.#picks.filter);
    this.#drag = new Drag({ engine, picks: this.#picks, session: this.#surfaces.session });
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
  filter(name: string): void {
    // A drag runs until it is committed or cancelled.
    if (this.#drag.running) return;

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
    if (this.#drag.running) return true;

    if (!this.#offers(asked)) return false;

    this.act(asked);

    return true;
  }

  keyUp({ key }: Readonly<KeyInput>): void {
    this.#cameras.space(key, false);
  }

  /** What a menu item, a button or a key asks for. One not offered here does nothing. */
  act(action: Action): void {
    if (this.#drag.running || !this.#offers(action)) return;

    this.#picks.close();

    if (action === "alignView") this.#cameras.align();
    else if (isSurfaced(action)) this.#choose(this.#surfaces.act(action));
    else if (action === "properties") this.#picks.inspect();
    else if (action === "undo" || action === "redo" || action === "delete") this.#step(action);
    else this.#choose(action);

    this.#publish();
  }

  /** A value entered in the inspector: an element's number, one undo step, or its foot's day. */
  enter(entry: Entry): void {
    if (this.#drag.running) return;

    this.#surfaces.enter(entry);
    this.#publish();
  }

  /** Values typed into the value box, one for each of its fields, taken together. */
  type(values: readonly number[]): void {
    this.#tool.type?.(values, this.#desk(this.#cameras.first));
    this.#publish();
  }

  /** A step from the history or Delete: what the mode held of the last step goes. */
  #step(action: "undo" | "redo" | "delete"): void {
    if (action === "delete") this.#edit({ op: "delete", ids: this.#picks.selected });
    else this.#stepped(this.#engine[action]());

    this.#tool.forget?.();
  }

  /** Whether `action` is offered here: a built mode of the filter, a verb on a selection. */
  #offers(action: Action): boolean {
    if (action === "delete" || action === "properties") return this.#picks.selected.length > 0;

    if (action === "alignView") return this.#cameras.aligning;

    if (action === "undo" || action === "redo") return true;

    if (isSurfaced(action)) return this.#surfaces.offers(action);

    return this.#modes.includes(action);
  }

  /** What a mode reaches of the editor, on canvas `name`. */
  #desk(name: string): Desk {
    return deskOf(name, {
      cameras: this.#cameras,
      picks: this.#picks,
      drag: this.#drag,
      published: this.#published,
      edit: (operation) => this.#edit(operation),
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
  #choose(mode: Mode | undefined): void {
    const tool = mode === undefined ? undefined : TOOLS[mode];

    if (mode === undefined || tool === undefined) return;

    this.#mode = mode;
    this.#tool = tool();
  }

  /** Runs `operation` as one undo step; refused, nothing changed. */
  #edit(operation: Operation): boolean {
    return this.#stepped(this.#engine.apply(operation));
  }

  /** The right button let go where it was pressed opens the menu: what the mode held goes. */
  #menu(pointed: Readonly<Pointed>, canvas: string): void {
    const { ray, pixel } = pointed;

    if (this.#drag.running || !this.#right.clicked(pointed)) return;

    this.#picks.menu(ray, pixel, this.#modes, this.#cameras.menu(canvas, ray));
    this.#tool.forget?.();
  }

  /** What a step answered, told to picking; a step taken is one more unsaved. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  #stepped(result: Answer | Refused): boolean {
    if (!this.#picks.answered(result)) return false;

    this.#cameras.leave((face) => result.deleted.includes(face));
    this.#surfaces.session.edited();

    return true;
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
      grip: GRIPPED.includes(this.#mode)
        ? this.#drag.gripOf(this.#picks.selected, this.#picks.answers)
        : undefined,
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    this.#published.publish(this.#made());
  }
}
