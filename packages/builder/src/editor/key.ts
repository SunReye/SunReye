// The document's random key (ADR 34), given by the host when the document is first made and kept
// through every save: the core maps it and each string's scene id to its own string id. The core
// serves every stored document keyed; a draft the browser mirrored before keys gets one when it is
// restored, so each save after names the same key.

/** An empty document of a fresh key. */
const empty = (key: string): string =>
  JSON.stringify({ version: 1, nextId: 1, key, scene: { buildings: [] } });

/** `document` with a key: its own, else `fresh`'s; an empty one where there is none. A document
 * that is no JSON object is left for the engine to refuse. */
export function keyed(
  document: string | undefined,
  fresh: () => string = () => crypto.randomUUID(),
): string {
  if (document === undefined) return empty(fresh());

  let parsed: unknown;

  try {
    parsed = JSON.parse(document);
  } catch {
    return document;
  }

  if (!(parsed instanceof Object) || Array.isArray(parsed) || "key" in parsed) return document;

  // Written in as text: every other byte stays as the engine saved it.
  return document.replace(/^\s*\{/u, `{"key":${JSON.stringify(fresh())},`);
}
