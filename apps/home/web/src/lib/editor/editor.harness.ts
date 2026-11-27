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
  type PointerInput,
  type Store,
  type Unkept,
} from "../../../../../../packages/builder/src/editor/editor.ts";
import { observed, type Call } from "../../../../../../packages/builder/src/editor/observed.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** The canvas every test draws on, in CSS pixels. */
export const CANVAS: Canvas = { width: 800, height: 600 };

/** 27 November 2026, 14:30 where the test runs. */
export const NOW = new Date(2026, 10, 27, 14, 30).getTime();

const PLAIN: Modifiers = { shift: false, ctrl: false, alt: false, meta: false };

/** One Save the store was asked for, answered by the test. */
export interface Asked {
  readonly document: string;
  readonly appliesFrom: string;
  /** Answers it: kept, or not kept and why. */
  readonly answer: (unkept?: Unkept) => void;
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

/** An editor on a fresh engine, opened on `document` where one is stored. */
export function bench(document?: string): Bench {
  const engine = openEngine(instance.exports);
  const calls: Call[] = [];
  const asked: Asked[] = [];

  const store: Store = {
    save: (change) => {
      const { promise, resolve, reject } = Promise.withResolvers<Unkept | undefined>();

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
    ...(document !== undefined && { document }),
  });

  editor.canvas(CANVAS);

  return { editor, engine, calls, asked };
}

/** The names of the calls made. */
export const named = (calls: readonly Call[]): string[] => calls.map(({ name }) => name);

/** What the calls were made with. */
export const made = (calls: readonly Call[]): unknown[][] => calls.map(({ args }) => [...args]);

type Phase = PointerInput["phase"];

/** A left mouse button at `pixel` of the canvas, as a ray through the camera now published. */
export function pointer(
  editor: Editor,
  phase: Phase,
  pixel: Pixel,
  init: Partial<Pick<PointerInput, "button" | "kind" | "id">> = {},
): void {
  editor.pointer({
    phase,
    id: 1,
    kind: "mouse",
    button: 0,
    modifiers: PLAIN,
    ray: rayThrough(editor.view.camera, CANVAS, pixel),
    ...init,
  });
}

/** A press and a release in one place. */
export function click(editor: Editor, pixel: Pixel): void {
  pointer(editor, "down", pixel);
  pointer(editor, "up", pixel);
}

/** A left mouse button aimed at a place on the ground, x and z, from the camera now published. */
export function aimed(editor: Editor, phase: Phase, [x, z]: readonly [number, number]): void {
  const { eye } = frameOf(editor.view.camera);
  const toward = [x - eye[0], -eye[1], z - eye[2]] as const;
  const length = Math.hypot(...toward);

  editor.pointer({
    phase,
    id: 1,
    kind: "mouse",
    button: 0,
    modifiers: PLAIN,
    ray: {
      origin: eye,
      direction: [toward[0] / length, toward[1] / length, toward[2] / length],
    },
  });
}

/** A click on a place on the ground. */
export function clickOn(editor: Editor, place: readonly [number, number]): void {
  aimed(editor, "down", place);
  aimed(editor, "up", place);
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
