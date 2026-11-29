// Resize's and Edit shape's handles under test (#925): the one standing on an element, and drags
// of it by metres in the scene, through the pixels the camera shows them at.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import type { Derived } from "@sunreye/scene";
import type { Pixel, Vec3 } from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { pointer, shownAt, type Bench, type Init } from "./editor.harness.ts";

/** A handle that stands on an element. */
export type Standing = Extract<Handle, { readonly id: number }>;

/** Whether `handle` is the one of `kind` on element `id`. */
const isOn = <Kind extends Standing["handle"]>(
  handle: Handle,
  kind: Kind,
  id: number,
): handle is Extract<Standing, { readonly handle: Kind }> =>
  handle.handle === kind && "id" in handle && handle.id === id;

/** The handle of `kind` on element `id`. */
export function handleOn<Kind extends Standing["handle"]>(
  editor: Editor,
  kind: Kind,
  id: number,
): Extract<Standing, { readonly handle: Kind }> {
  for (const handle of editor.view.handles) if (isOn(handle, kind, id)) return handle;

  throw new RangeError(`no ${kind} handle on ${id}`);
}

/** The handles shown, each as its kind and its element. */
export const standing = (editor: Editor): [string, number][] =>
  editor.view.handles.flatMap((handle): [string, number][] =>
    "id" in handle ? [[handle.handle, handle.id]] : [],
  );

/** Where `handle` is pressed: where it stands, a line in its middle. */
const pressOf = (handle: Standing): Vec3 =>
  handle.handle === "line"
    ? [
        (handle.from[0] + handle.to[0]) / 2,
        (handle.from[1] + handle.to[1]) / 2,
        (handle.from[2] + handle.to[2]) / 2,
      ]
    : handle.at;

/** Presses the handle of `kind` on `id` and moves it by each of `offsets` in turn, x, y and z
 * from where it was pressed, without letting go; answers the last pixel. */
export function dragHandle(
  editor: Editor,
  kind: Standing["handle"],
  id: number,
  offsets: readonly Vec3[] = [],
  init: Init = {},
): Pixel {
  const at = pressOf(handleOn(editor, kind, id));
  // Every place through the camera as it is at the press.
  const pixels = offsets.map(([x, y, z]) => shownAt(editor, [at[0] + x, at[1] + y, at[2] + z]));
  let last = shownAt(editor, at);

  pointer(editor, "down", last, init);

  for (const pixel of pixels) {
    last = pixel;
    pointer(editor, "move", pixel, init);
  }

  return last;
}

/** The calls that edit: everything but reads, picks, snap candidates and the scene's list. */
export const edits = (calls: readonly Call[]): Call[] =>
  calls.filter(
    ({ name }) => name !== "read" && name !== "pick" && name !== "nearby" && name !== "elements",
  );

/** The operations `calls` began or previewed. */
export const dragged = (calls: readonly Call[]): unknown[] =>
  calls.flatMap((call) => (call.name === "begin" || call.name === "preview" ? [call.args[0]] : []));

/** A value to the micrometre. */
export const micro = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** The values of the Resizes `calls` began or previewed, each to the micrometre. */
export const sizesOf = (calls: readonly Call[]): (number | number[])[] =>
  calls.flatMap((call) => {
    const operation = call.name === "begin" || call.name === "preview" ? call.args[0] : undefined;

    if (operation?.op !== "resize") return [];

    return [
      operation.handle === "corner" ? operation.value.map((v) => micro(v)) : micro(operation.value),
    ];
  });

/** What the engine reads for element `id`. */
function valueOf(engine: Bench["engine"], id: number): Derived | undefined {
  const reading = engine.read([id]);

  return "refused" in reading ? undefined : reading.derived.get(id);
}

/** An edge's length as the engine reads it, to the micrometre. */
export function lengthOf(engine: Bench["engine"], edge: number): number {
  const value = valueOf(engine, edge);

  return value?.kind === "edge" ? micro(value.length) : NaN;
}

/** A point's place as the engine reads it, x and z to the micrometre. */
export function placeOf(engine: Bench["engine"], point: number): number[] {
  const value = valueOf(engine, point);

  return value?.kind === "point" ? [micro(value.x), micro(value.z)] : [];
}

/** A part's eave and ridge heights as the engine reads them, to the micrometre. */
export function heightsOf(engine: Bench["engine"], part: number): number[] {
  const value = valueOf(engine, part);

  return value?.kind === "part" ? [micro(value.eaveHeight), micro(value.ridgeHeight)] : [];
}

/** A face's pitch, to the micrometre of a degree, and the edge it rises from. */
export function faceOf(engine: Bench["engine"], face: number): (number | undefined)[] {
  const value = valueOf(engine, face);

  return value?.kind === "face" ? [micro(value.pitch), value.baseEdge] : [];
}
