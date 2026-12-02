// Why the host has no year's run for the Ertrag level (ADR 37, #1000), in its words: no location,
// or the typical year still made. Lent by the inspector, read where the level shows.
import { getContext, setContext } from "svelte";

const KEY = Symbol("ertrag-note");

/** Lends `note`, read as it is, to the Ertrag level below. */
export function lendErtragNote(note: () => string | undefined): void {
  setContext(KEY, note);
}

/** The note lent above; none where nothing lends one. */
export function ertragNoteOf(): string | undefined {
  return getContext<(() => string | undefined) | undefined>(KEY)?.();
}

/** A component's context that lends `note`, for a test rendering the level alone. */
export const noteContext = (note: string): Map<symbol, () => string> =>
  new Map([[KEY, () => note]]);
