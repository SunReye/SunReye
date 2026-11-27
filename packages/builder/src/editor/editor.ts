// The editor's controller (ADRs 31, 32, #908): pointer rays, keys and chosen actions in, one
// view state out. It reaches the engine only through `@sunreye/scene`, holds no geometry, and
// draws nothing: a canvas makes its rays and draws its view. Loads no three.js.
import type { Engine, Operation } from "@sunreye/scene";
import { OPENING, pixelOf, type Camera, type Canvas } from "./camera.ts";
import { rectangle } from "./rectangle.ts";
import { select } from "./select.ts";
import { openSession, type Saving, type Session, type Store, type Unkept } from "./session.ts";
import type { Modifiers, PointerInput, Shown, Tool } from "./tool.ts";

export type { Modifiers, PointerInput, Store, Unkept };

/** The modes (ADR 31). */
export type Mode = "select" | "rectangle";

/** What a menu item, a button or a key asks for: a mode by its name, or Save. */
export type Action = Mode | "save";

/** A key going down. */
export interface KeyInput {
  /** As the browser names it: `b`, `Escape`. */
  readonly key: string;
  readonly modifiers: Modifiers;
}

/** Everything a surface of the editor draws from. */
export interface View extends Shown, Saving {
  readonly mode: Mode;
  readonly camera: Camera;
}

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
  /** The stored document the scene opens on; none for an empty scene. */
  readonly document?: string;
}

const TOOLS = { select, rectangle } satisfies Record<Mode, () => Tool>;

/** What each key asks for (ADR 31), by its chord: Ctrl or Cmd is `mod+`. */
const KEYS = new Map<string, Action | "back">([
  ["escape", "back"],
  ["b", "rectangle"],
  ["mod+s", "save"],
]);

/** A key's chord: its name in lower case behind the modifiers held, Shift aside. */
const chordOf = ({ key, modifiers: { ctrl, alt, meta } }: Readonly<KeyInput>): string =>
  `${ctrl || meta ? "mod+" : ""}${alt ? "alt+" : ""}${key.toLowerCase()}`;

/** What the view state is made of: a part is another object whenever it changed. */
interface Parts {
  readonly mode: Mode;
  readonly camera: Camera;
  readonly saving: Saving;
  readonly shown: Shown;
}

const viewOf = ({ mode, camera, saving, shown }: Parts): View => ({
  mode,
  camera,
  ...saving,
  ...shown,
});

export class Editor {
  readonly #engine: Readonly<Engine>;
  readonly #session: Session;
  readonly #listeners = new Set<(view: View) => void>();
  #mode: Mode = "select";
  #tool: Tool = select();
  #camera = OPENING;
  #canvas: Canvas = { width: 1, height: 1 };
  #parts: Parts;
  #view: View;

  /** An editor on `engine`, its scene loaded from `document`. A stored document the engine does
   * not read throws its refusal's code: nothing is edited over a layout that cannot be shown. */
  constructor({ engine, clock, store, document }: Readonly<Opening>) {
    if (document !== undefined) {
      const loaded = engine.load(document);

      if ("refused" in loaded) throw new Error(loaded.refused.code);
    }

    this.#engine = engine;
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

  pointer(input: Readonly<PointerInput>): void {
    const { origin, direction } = input.ray;

    const pixel = pixelOf(this.#camera, this.#canvas, [
      origin[0] + direction[0],
      origin[1] + direction[1],
      origin[2] + direction[2],
    ]);

    if (pixel === undefined) return;

    this.#tool.pointer(
      { ...input, pixel },
      {
        camera: this.#camera,
        canvas: this.#canvas,
        look: (camera) => {
          this.#camera = camera;
        },
        edit: (operation) => this.#edit(operation),
      },
    );
    this.#publish();
  }

  /** Answers whether it took the key: one it has no use for is the browser's. */
  key(input: Readonly<KeyInput>): boolean {
    const asked = KEYS.get(chordOf(input));

    if (asked === undefined) return false;

    if (asked !== "back") {
      this.act(asked);

      return true;
    }

    const taken = this.#escape();

    this.#publish();

    return taken;
  }

  /** What a menu item or a button asks for. */
  act(action: Action): void {
    if (action === "save") this.#session.save();
    else this.#choose(action);

    this.#publish();
  }

  /** Esc takes back the innermost thing (ADR 31): what the mode holds, then the mode. */
  #escape(): boolean {
    if (this.#tool.escape()) return true;

    if (this.#mode === "select") return false;

    this.#choose("select");

    return true;
  }

  /** Chooses `mode`, made anew: what the mode before held is gone. */
  #choose(mode: Mode): void {
    this.#mode = mode;
    this.#tool = TOOLS[mode]();
  }

  /** Runs `operation` as one undo step; refused, nothing changed. */
  #edit(operation: Operation): boolean {
    if ("refused" in this.#engine.apply(operation)) return false;

    this.#session.edited();

    return true;
  }

  #made(): Parts {
    return {
      mode: this.#mode,
      camera: this.#camera,
      saving: this.#session.shown,
      shown: this.#tool.shown,
    };
  }

  /** Publishes the view state where a part of it changed. */
  #publish(): void {
    const before = this.#parts;
    const parts = this.#made();

    if (
      parts.mode === before.mode &&
      parts.camera === before.camera &&
      parts.saving === before.saving &&
      parts.shown === before.shown
    ) {
      return;
    }

    this.#parts = parts;
    this.#view = viewOf(parts);

    for (const listener of this.#listeners) listener(this.#view);
  }
}
