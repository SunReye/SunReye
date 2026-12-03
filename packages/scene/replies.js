// What the glue crate's replies are, in the engine wrapper's terms: the guards that trust its own
// shape past the top level (ADRs 2, 30).

/** @import { Fit } from "./fit.d.ts" */
/** @import { Check, Powered, Derived, Element, FlowLine, Hit, Id, Landed, Nearby, Notice, Rectangle, Refused, Silhouette, Sun, Triangle, YearResults, FaceMap } from "./engine.d.ts" */

/** @typedef {NonNullable<import("./engine.d.ts").Mesh["finishes"]>} Finishes An item's mesh's runs. */

/** @typedef {readonly [offset: number, count: number]} Span Bytes after the header. */

/**
 * A reading in a header.
 * @typedef {{
 *   readonly meshes: readonly { readonly id: Id, readonly positions: Span, readonly indices: Span, readonly tint?: string, readonly finishes?: Finishes }[],
 *   readonly derived: readonly (Derived & { readonly id: Id })[],
 * }} Sent
 */

/**
 * @typedef {Sent & {
 *   readonly created: readonly Id[],
 *   readonly deleted: readonly Id[],
 *   readonly warnings: readonly Notice[],
 *   readonly lines: readonly FlowLine[],
 * }} SentAnswer
 */

/** @typedef {{ readonly error: string }} Failure A call the host got wrong. */

/**
 * @template T
 * @typedef {{ readonly ok: T } | Refused} Replied
 */

/** @type {(value: unknown) => boolean} */
const isReply = (value) =>
  value instanceof Object && ("ok" in value || "refused" in value || "error" in value);

/** @type {(value: unknown) => value is Replied<SentAnswer> | Failure} */
export const isAnswer = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Sent> | Failure} */
export const isReading = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Rectangle> | Failure} */
export const isRectangle = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<readonly Triangle[]> | Failure} */
export const isTriangles = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Landed> | Failure} */
export const isLanded = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Fit> | Failure} */
export const isFit = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Hit | null> | Failure} */
export const isHit = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Nearby> | Failure} */
export const isNearby = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: readonly Element[] } | Failure} */
export const isListed = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: readonly FlowLine[] } | Failure} */
export const isLined = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: readonly Check[] } | Failure} */
export const isChecked = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: Powered } | Failure} */
export const isPowered = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: Sun } | Failure} */
export const isSun = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<YearResults> | Failure} */
export const isYear = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<{ readonly months: readonly number[] }> | Failure} */
export const isPart = (value) => isReply(value);

/**
 * @typedef {{ readonly faces: readonly (Omit<FaceMap, "values"> & { readonly values: Span })[] }} SentMaps
 * The maps as the header names them, each face's values by byte offset and count.
 */

/** @type {(value: unknown) => value is Replied<{ readonly table: number }> | Failure} The kept
 * layers, the table's length before the years. */
export const isKept = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<{ readonly traced: boolean, readonly cells: number } | null> | Failure}
 * A share of the shading table, or none past its limit of cells. */
export const isTraced = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<boolean> | Failure} */
export const isTaken = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<SentMaps> | Failure} */
export const isMaps = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<Omit<Silhouette, "shade">> | Failure} */
export const isSilhouette = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<readonly Id[]> | Failure} */
export const isPlaced = (value) => isReply(value);

/** @type {(value: unknown) => value is Replied<string> | Failure} */
export const isSaved = (value) => isReply(value);

/** @type {(value: unknown) => value is { readonly ok: number | null } | Failure} A count, or none. */
export const isCounted = (value) => isReply(value);
