// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import type { Answer, Engine, Operation, Refused } from "@sunreye/scene";
import { boxedKind, type Mode } from "./filter.ts";
import { chordOf, KEYS, type Action, type KeyInput } from "./keys.ts";
import type { Opening } from "./opening.ts";
import { Picks } from "./picks.ts";
import { openSession, type Session, type Store, type Unkept } from "./session.ts";
import type { Desk, Modifiers, PointerInput, Tool } from "./tool.ts";
import { builtOf, TOOLS } from "./tools.ts";
import { unchanged, viewOf, type Parts, type View } from "./view.ts";
import { Views, type Asked, type Canvas, type Look, type WheelInput } from "./views.ts";

export type {
  Action,
  KeyInput,
  Look,
  Mode,
  Modifiers,
  Opening,
  PointerInput,
  Store,
  Unkept,
  View,
  WheelInput,
};

export class Editor {
  readonly #engine: Readonly<Engine>;
  readonly #session: Session;
  readonly #picks: Picks;
  readonly #listeners = new Set<(view: View) => void>();
  #mode: Mode = "select";
  #modes: readonly Mode[];
  #tool: Tool = TOOLS.select();
  readonly #cameras: Views;
  #parts: Parts;
  #view: View;

  /** An editor on `engine`, its scene loaded from `document`. A stored document the engine does
   * not read throws its refusal's code: nothing is edited over a layout that cannot be shown. */
  constructor({ engine, clock, store, filters, document, canvases, views }: Readonly<Opening>) {
    this.#engine = engine;
    this.#cameras = new Views({
      engine,
      canvases: canvases ?? { main: "3d" },
      now: clock.now,
      keeping: views,
    });
    this.#picks = new Picks(engine, filters);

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
    this.#parts = this.#made();
    this.#view = viewOf(this.#parts);
  }

  /** The view state now. */
  get view(): View {
    return this.#view;
  }

  /** Tells `listener` each new view state; the answer stops it. */
  subscribe(listener: (view: View) => void): () => void {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** The size of canvas `name`, the first where it names none: screen distances are judged on
   * it. */
  canvas(canvas: Canvas, name = this.#cameras.first): void {
    this.#cameras.resize(name, canvas);
  }

  /** Switches canvas `name`, the first where it names none, between its cameras, or flies it to
   * a preset view. */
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
    this.#picks.choose(name);
    this.#modes = builtOf(this.#picks.filter);

    // A filter whose click picks no face has no roof view.
    if (boxedKind(this.#picks.filter) !== "face") this.#cameras.leave();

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
    else if (input.button === 2)
      this.#picks.right(pointed, this.#modes, () => this.#cameras.menu(canvas, input.ray));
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

  /** Answers whether it took the key: one it has no use for, or whose action is not offered, is
   * the browser's. */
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

    if (!this.#offers(asked)) return false;

    this.act(asked);

    return true;
  }

  /** A key let go. */
  keyUp({ key }: Readonly<KeyInput>): void {
    this.#cameras.space(key, false);
  }

  /** What a menu item, a button or a key asks for. One not offered here does nothing. */
  act(action: Action): void {
    if (!this.#offers(action)) return;

    this.#picks.close();

    if (action === "alignView") this.#cameras.align();
    else if (action === "save") this.#session.save();
    else if (action === "undo" || action === "redo") this.#stepped(this.#engine[action]());
    else if (action === "delete") this.#edit({ op: "delete", ids: this.#picks.selected });
    else if (action === "properties") this.#picks.inspect();
    else this.#choose(action);

    this.#publish();
  }

  /** Whether `action` can be asked for here: a mode the filter offers and is built, a verb on a
   * selection. */
  #offers(action: Action): boolean {
    if (action === "delete" || action === "properties") return this.#picks.selected.length > 0;

    if (action === "alignView") return this.#cameras.aligning;

    if (action === "save" || action === "undo" || action === "redo") return true;

    return this.#modes.includes(action);
  }

  #desk(name: string): Desk {
    const camera = this.#cameras.cameraOf(name);
    const canvas = this.#cameras.sizeOf(name);

    return {
      camera,
      canvas,
      drag: (by) => {
        this.#cameras.dragged(name, by);
      },
      edit: (operation) => this.#edit(operation),
      click: (ray, adding) => {
        const picked = this.#picks.click(ray, adding);

        // A roof face clicked opens its roof view (ADR 32): only a filter that picks faces
        // before their parts does.
        if (!adding && picked?.kind === "face") this.#cameras.roof(name, picked.id);
      },
      box: (box) => {
        this.#picks.box(box, { camera, canvas });
      },
      hover: (ray) => {
        this.#picks.hover(ray);
      },
    };
  }

  /** Esc takes back the innermost thing (ADR 31): the menu, what the mode holds, the mode, then
   * the roof view. */
  #escape(): boolean {
    if (this.#picks.close() || this.#tool.escape()) return true;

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

  /** Runs `operation` as one undo step; refused, nothing changed. */
  #edit(operation: Operation): boolean {
    return this.#stepped(this.#engine.apply(operation));
  }

  /** What a step answered, told to picking; a step taken is one more unsaved. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  #stepped(result: Answer | Refused): boolean {
    if (!this.#picks.answered(result)) return false;

    this.#cameras.leave((face) => result.deleted.includes(face));
    this.#session.edited();

    return true;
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
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    const before = this.#parts;
    const parts = this.#made();

    if (unchanged(before, parts)) return;

    this.#parts = parts;
    this.#view = viewOf(parts);

    for (const listener of this.#listeners) listener(this.#view);
  }
}
