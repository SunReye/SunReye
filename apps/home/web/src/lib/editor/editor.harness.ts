// The editor's controller under test (#908, Testing Decisions): a real engine behind a
// pass-through that records every call, a clock the test holds, a store it answers by hand, and
// pointers as rays through the camera the controller last published. No WebGL.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import { openEngine, type Engine } from "@sunreye/scene";
import {
  frameOf,
  rayThrough,
  type Canvas,
  type Pixel,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import {
  Editor,
  type Modifiers,
  type Opening,
  type PointerInput,
  type Store,
  type Unkept,
} from "../../../../../../packages/builder/src/editor/editor.ts";
import { observed, type Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { HOME_FILTERS } from "./filters.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** The canvas every test draws on, in CSS pixels. */
const CANVAS: Canvas = { width: 800, height: 600 };

/** 27 November 2026, 14:30 where the test runs. */
const NOW = new Date(2026, 10, 27, 14, 30).getTime();

const PLAIN: Modifiers = { shift: false, ctrl: false, alt: false, meta: false };

/** One Save the store was asked for, answered by the test. */
export interface Asked {
  readonly document: string;
  readonly appliesFrom: string;
  /** Answers it: kept, or not kept and why. */
  readonly answer: (answer: "kept" | Unkept) => void;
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
}

/** What a test may open its editor with: the host's filters, Home's without any. */
export interface Opened {
  readonly filters?: Opening["filters"];
}

/** An editor on a fresh engine, opened on `document` where one is stored. */
export function bench(document?: string, { filters = HOME_FILTERS }: Opened = {}): Bench {
  const engine = openEngine(instance.exports);
  const calls: Call[] = [];
  const asked: Asked[] = [];

  const store: Store = {
    save: (change) => {
      const { promise, resolve, reject } = Promise.withResolvers<"kept" | Unkept>();

      asked.push({
        ...change,
        answer: resolve,
        lose: () => {
          reject(new TypeError("Failed to fetch"));
        },
      });

      return promise;
    },
  };

  const editor = new Editor({
    engine: observed(engine, (call) => {
      calls.push(call);
    }),
    clock: { now: () => NOW },
    store,
    filters,
    ...(document !== undefined && { document }),
  });

  editor.canvas(CANVAS);

  return { editor, engine, calls, asked };
}

/** The names of the calls made. */
export const named = (calls: readonly Call[]): string[] => calls.map(({ name }) => name);

/** What the calls were made with. */
export const made = (calls: readonly Call[]): unknown[][] => calls.map(({ args }) => [...args]);

/** What a test may say of a pointer: its button, kind and id, and the keys held. */
export type Init = Partial<Pick<PointerInput, "button" | "kind" | "id">> & {
  readonly held?: Partial<Modifiers>;
};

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
  editor.pointer(input(phase, rayThrough(editor.view.camera, CANVAS, pixel), init));
}

/** A pointer aimed at a place in the scene, x, y and z, from the camera now published. */
export function aimedAt(
  editor: Editor,
  phase: PointerInput["phase"],
  [x, y, z]: readonly [number, number, number],
  init: Init = {},
): void {
  const { eye } = frameOf(editor.view.camera);
  const toward = [x - eye[0], y - eye[1], z - eye[2]] as const;
  const length = Math.hypot(...toward);

  editor.pointer(
    input(
      phase,
      { origin: eye, direction: [toward[0] / length, toward[1] / length, toward[2] / length] },
      init,
    ),
  );
}

/** A left mouse button aimed at a place on the ground, x and z, from the camera now published. */
export function aimed(
  editor: Editor,
  phase: PointerInput["phase"],
  [x, z]: readonly [number, number],
): void {
  aimedAt(editor, phase, [x, 0, z]);
}

/** A click on a place on the ground. */
export function clickOn(editor: Editor, place: readonly [number, number]): void {
  aimed(editor, "down", place);
  aimed(editor, "up", place);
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
