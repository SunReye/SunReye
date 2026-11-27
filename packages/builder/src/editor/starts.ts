// Where a scene starts (ADR 35 *Templates*): the templates an empty scene offers, each placed
// centred on the origin at its own size, its main eave south as its generator makes it.
import type { Operation, Template } from "@sunreye/scene";

/** Each template, as the offer lists them, and its wall line before any turn: width along x by
 * depth along z (ADR 35). */
export const TEMPLATES: readonly (readonly [Template, number, number])[] = [
  ["detachedHouse", 10, 8],
  ["bungalow", 12, 10],
  ["hipRoofHouse", 11, 9],
  ["lHouse", 12, 12],
  ["terraceEnd", 6, 10],
];

/** What the offer's buttons ask for: a template, or the scene left empty. */
export type Start = `template.${Template}` | "empty";

const STARTS = new Map<string, Operation | undefined>([
  ...TEMPLATES.map(([template, width, depth]): [string, Operation] => [
    `template.${template}`,
    { op: "placeTemplate", template, corner: [-width / 2, -depth / 2] },
  ]),
  ["empty", undefined],
]);

export const isStart = (action: string): action is Start => STARTS.has(action);

/** The operation that places what `start` names, centred on the origin; none for empty. */
export const placing = (start: Start): Operation | undefined => STARTS.get(start);
