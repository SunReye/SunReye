// The editor's controller under test (#908, Testing Decisions): a real engine behind a
// pass-through that records every call, a clock the test holds, a store it answers by hand, and
// pointers as rays through the camera the controller last published. No WebGL.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import { openEngine, type Engine, type Operation } from "@sunreye/scene";
import {
  pixelOf,
  rayThrough,
  type Camera,
  type Canvas,
  type Pixel,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Drafts } from "../../../../../../packages/builder/src/editor/draft.ts";
import type { Kept } from "../../../../../../packages/builder/src/editor/session.ts";
import {
  Editor,
  type Modifiers,
  type Opening,
  type PointerInput,
  type Store,
  type Unkept,
} from "../../../../../../packages/builder/src/editor/editor.ts";
import { observed, type Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** The document of an empty scene once `operations` ran, each as one step. */
export function documentOf(...operations: readonly Operation[]): string {
  const engine = openEngine(instance.exports);

  for (const operation of operations) {
    const result = engine.apply(operation);

    if ("refused" in result) throw new Error(result.refused.code);
  }

  return saved(engine);
}

/** The canvas every test draws on, in CSS pixels. */
export const CANVAS: Canvas = { width: 800, height: 600 };

/** 27 November 2026, 14:30 where the test runs. */
const NOW = new Date(2026, 10, 27, 14, 30).getTime();

const PLAIN: Modifiers = { shift: false, ctrl: false, alt: false, meta: false };

/** The core's answer to a Save it kept, without warnings. */
export const KEPT: Kept = { appliesFrom: new Date(2026, 10, 27).toISOString(), warnings: [] };

/** A browser's storage for drafts, held by the test: a crash leaves it as it was. */
export interface Storage extends Drafts {
  /** What is mirrored now; none where nothing is. */
  readonly text: string | null;
}

/** An empty storage. */
export function storage(): Storage {
  let text: string | null = null;

  return {
    get text() {
      return text;
    },
    read: () => text,
    write: (written) => {
      text = written;
    },
    drop: () => {
      text = null;
    },
  };
}

/** One Save the store was asked for, answered by the test. */
export interface Asked {
  readonly document: string;
  readonly appliesFrom: string;
  /** Answers it: kept, or not kept and why. */
  readonly answer: (answer: Kept | Unkept) => void;
  /** Loses the core: the request fails. */
  readonly lose: () => void;
}

export interface Bench {
  readonly editor: Editor;
  /** The real engine, for the test's own reads: its calls are not recorded. */
  readonly engine: Engine;
  /** Every call the controller made, in order. */
  readonly calls: Call[];
  /** Every Save the controller asked the store for, in order. */
  readonly asked: Asked[];
  /** Moves the clock on by `ms` and plays the frame the host would draw then. */
  readonly later: (ms: number) => void;
  /** The page goes idle: what waited for it runs. */
  readonly idle: () => void;
}

/** What a test may open an editor with beside its document. */
export type Benched = Partial<
  Pick<Opening, "canvases" | "views" | "filters" | "drafts" | "library" | "optimizers" | "devices">
>;

/** An editor on a fresh engine, opened on `document` where one is stored. */
/** A store that asks the test for each Save's answer, noting each in `asked`. */
const storeAsking = (asked: Asked[]): Store => ({
  save: (change) => {
    const { promise, resolve, reject } = Promise.withResolvers<Kept | Unkept>();

    asked.push({
      ...change,
      answer: resolve,
      lose: () => {
        reject(new TypeError("Failed to fetch"));
      },
    });

    return promise;
  },
});

export function bench(document?: string, opening: Benched = {}): Bench {
  const engine = openEngine(instance.exports);
  const calls: Call[] = [];
  const asked: Asked[] = [];
  const waiting: (() => void)[] = [];
  let now = NOW;

  const editor = new Editor({
    engine: observed(engine, (call) => {
      calls.push(call);
    }),
    clock: {
      now: () => now,
      idle: (then) => {
        waiting.push(then);
      },
    },
    store: storeAsking(asked),
    filters: HOME_FILTERS,
    levels: HOME_LEVELS,
    ...(document !== undefined && { document }),
    ...opening,
  });

  for (const name of Object.keys(opening.canvases ?? { main: "3d" })) editor.canvas(CANVAS, name);

  return {
    editor,
    engine,
    calls,
    asked,
    later: (ms) => {
      now += ms;
      editor.tick();
    },
    idle: () => {
      for (const then of waiting.splice(0)) then();
    },
  };
}

/** The names of the calls made. */
export const named = (calls: readonly Call[]): string[] => calls.map(({ name }) => name);

/** What the calls were made with. */
export const made = (calls: readonly Call[]): unknown[][] => calls.map(({ args }) => [...args]);

/** What a test may say of a pointer: its button, kind, id and canvas, and the keys held. */
export type Init = Partial<Pick<PointerInput, "button" | "kind" | "id" | "canvas">> & {
  readonly held?: Partial<Modifiers>;
};

/** The camera canvas `name` shows, the first's where it names none. */
function cameraOf(editor: Editor, name: string | undefined): Camera {
  const seen = name === undefined ? undefined : editor.view.cameras[name];

  return seen?.camera ?? editor.view.camera;
}

/** A pointer input from `init`, a left mouse button without keys unless it says otherwise. */
const input = (
  phase: PointerInput["phase"],
  ray: PointerInput["ray"],
  { held, ...init }: Init,
): PointerInput => ({
  phase,
  id: 1,
  kind: "mouse",
  button: 0,
  modifiers: { ...PLAIN, ...held },
  ray,
  ...init,
});

/** A left mouse button at `pixel` of the canvas, as a ray through the camera now published. */
export function pointer(
  editor: Editor,
  phase: PointerInput["phase"],
  pixel: Pixel,
  init: Init = {},
): void {
  editor.pointer(input(phase, rayThrough(cameraOf(editor, init.canvas), CANVAS, pixel), init));
}

/** Where the camera now published shows a place in the scene, x, y and z. */
export function shownAt(
  editor: Editor,
  place: readonly [number, number, number],
  canvas?: string,
): Pixel {
  const pixel = pixelOf(cameraOf(editor, canvas), CANVAS, place);

  if (pixel === undefined) throw new RangeError(`${place.join(" ")} is behind the camera`);

  return pixel;
}

/** A pointer aimed at a place in the scene, x, y and z, through the camera now published. */
export function aimedAt(
  editor: Editor,
  phase: PointerInput["phase"],
  place: readonly [number, number, number],
  init: Init = {},
): void {
  pointer(editor, phase, shownAt(editor, place, init.canvas), init);
}

/** A left mouse button aimed at a place on the ground, x and z, from the camera now published. */
export function aimed(
  editor: Editor,
  phase: PointerInput["phase"],
  [x, z]: readonly [number, number],
  init: Init = {},
): void {
  aimedAt(editor, phase, [x, 0, z], init);
}

/** A click, with what `init` says, on a place on the ground. */
export function clickOn(editor: Editor, place: readonly [number, number], init: Init = {}): void {
  aimed(editor, "down", place, init);
  aimed(editor, "up", place, init);
}

/** A click, with what `init` says, on a place in the scene. */
export function clickAt(
  editor: Editor,
  place: readonly [number, number, number],
  init: Init = {},
): void {
  aimedAt(editor, "down", place, init);
  aimedAt(editor, "up", place, init);
}

/** A key without modifiers, or with those named. Answers whether the editor took it. */
export function key(editor: Editor, name: string, held: Partial<Modifiers> = {}): boolean {
  return editor.key({ key: name, modifiers: { ...PLAIN, ...held } });
}

/** A key let go. */
export function keyUp(editor: Editor, name: string): void {
  editor.keyUp({ key: name, modifiers: PLAIN });
}

/** The engine's scene as a document. */
export function saved(engine: Readonly<Engine>): string {
  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** The view state once the Save under way is answered. */
export async function answered(editor: Editor): Promise<void> {
  if (!editor.view.saving) return;

  const { promise, resolve } = Promise.withResolvers<boolean>();

  const stop = editor.subscribe((view) => {
    if (!view.saving) resolve(true);
  });

  await promise;
  stop();
}

/** The wheel turned by `delta` pixels at `pixel`: less than none zooms in. */
export function wheel(editor: Editor, pixel: Pixel, delta: number, canvas?: string): void {
  editor.wheel({
    ray: rayThrough(cameraOf(editor, canvas), CANVAS, pixel),
    delta,
    ...(canvas !== undefined && { canvas }),
  });
}
