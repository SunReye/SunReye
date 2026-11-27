// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import type { Answer, Engine, Operation, Refused } from "@sunreye/scene";
import { OPENING, pixelOf, type Canvas, type Pixel } from "./camera.ts";
import type { Filter, Mode } from "./filter.ts";
import { chordOf, KEYS, type Action, type KeyInput } from "./keys.ts";
import { Picks } from "./picks.ts";
import { rectangle } from "./rectangle.ts";
import { select } from "./select.ts";
import { openSession, type Session, type Store, type Unkept } from "./session.ts";
import { still, type Desk, type Modifiers, type PointerInput, type Tool } from "./tool.ts";
import { unchanged, viewOf, type Parts, type View } from "./view.ts";

export type { Action, KeyInput, Mode, Modifiers, PointerInput, Store, Unkept, View };

/** The time, held by the host so that a test holds it. */
export interface Clock {
  /** Milliseconds since 1970. */
  readonly now: () => number;
}

export interface Opening {
  /** An engine of its own: the editor edits the scene it holds. */
  readonly engine: Readonly<Engine>;
  readonly clock: Clock;
  readonly store: Store;
  /** The host's filters (ADR 31): the first is in force at the start. */
  readonly filters: readonly [Filter, ...Filter[]];
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string;
}

/** The modes built so far: each later mode registers its tool here. */
const TOOLS: Partial<Record<Mode, () => Tool>> = { select, rectangle };

/** The modes of `filter` that are built. */
const builtOf = ({ modes }: Readonly<Filter>): readonly Mode[] =>
  modes.filter((mode) => TOOLS[mode] !== undefined);

export class Editor {
  readonly #engine: Readonly<Engine>;
  readonly #session: Session;
  readonly #picks: Picks;
  readonly #listeners = new Set<(view: View) => void>();
  #mode: Mode = "select";
  #modes: readonly Mode[];
  #tool: Tool = select();
  #camera = OPENING;
  #canvas: Canvas = { width: 1, height: 1 };
  /** The right button's press, until it is let go. */
  #right: { readonly id: number; readonly at: Pixel } | undefined;
  #parts: Parts;
  #view: View;

  /** An editor on `engine`, its scene loaded from `document`. A stored document the engine does
   * not read throws its refusal's code: nothing is edited over a layout that cannot be shown. */
  constructor({ engine, clock, store, filters, document }: Readonly<Opening>) {
    this.#engine = engine;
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

  /** The size of the canvas the camera draws on: screen distances are judged on it. */
  canvas(canvas: Canvas): void {
    this.#canvas = canvas;
  }

  /** Puts the filter named `name` in force: what it cannot pick leaves the selection, and a mode
   * it does not offer for Select. */
  // fallow-ignore-next-line unused-class-member -- the host's call: Home's builder levels choose the filter (#928).
  filter(name: string): void {
    this.#picks.choose(name);
    this.#modes = builtOf(this.#picks.filter);

    if (!this.#modes.includes(this.#mode)) this.#choose("select");

    this.#publish();
  }

  pointer(input: Readonly<PointerInput>): void {
    const { origin, direction } = input.ray;

    const pixel = pixelOf(this.#camera, this.#canvas, [
      origin[0] + direction[0],
      origin[1] + direction[1],
      origin[2] + direction[2],
    ]);

    if (pixel === undefined) return;

    if (input.button === 2) this.#rightClick({ ...input, pixel });
    else {
      if (input.phase === "down") this.#picks.close();

      this.#tool.pointer({ ...input, pixel }, this.#desk());
    }

    this.#publish();
  }

  /** Answers whether it took the key: one it has no use for, or whose action is not offered, is
   * the browser's. */
  key(input: Readonly<KeyInput>): boolean {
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

  /** What a menu item, a button or a key asks for. One not offered here does nothing. */
  act(action: Action): void {
    if (!this.#offers(action)) return;

    this.#picks.close();

    if (action === "save") this.#session.save();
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

    if (action === "save" || action === "undo" || action === "redo") return true;

    return this.#modes.includes(action);
  }

  /** The right button: let go where it was pressed, it selects and opens the menu. */
  #rightClick({ phase, id, ray, pixel }: PointerInput & { readonly pixel: Pixel }): void {
    if (phase === "down") this.#right = { id, at: pixel };
    else if (phase !== "move" && this.#right?.id === id) {
      if (phase === "up" && still(this.#right.at, pixel)) this.#picks.menu(ray, pixel, this.#modes);

      this.#right = undefined;
    }
  }

  #desk(): Desk {
    return {
      camera: this.#camera,
      canvas: this.#canvas,
      look: (camera) => {
        this.#camera = camera;
      },
      edit: (operation) => this.#edit(operation),
      click: (ray, adding) => {
        this.#picks.click(ray, adding);
      },
      box: (box) => {
        this.#picks.box(box, { camera: this.#camera, canvas: this.#canvas });
      },
      hover: (ray) => {
        this.#picks.hover(ray);
      },
    };
  }

  /** Esc takes back the innermost thing (ADR 31): the menu, what the mode holds, then the mode. */
  #escape(): boolean {
    if (this.#picks.close() || this.#tool.escape()) return true;

    if (this.#mode === "select") return false;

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

    this.#session.edited();

    return true;
  }

  #made(): Parts {
    return {
      mode: this.#mode,
      modes: this.#modes,
      camera: this.#camera,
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
