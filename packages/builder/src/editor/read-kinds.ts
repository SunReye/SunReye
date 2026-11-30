// The elements of some kinds as the engine reads them: what the Strings level, the menu and the
// device pages read their rows from.
import type { Derived, Element, ElementKind, Engine, Id } from "@sunreye/scene";

/** What an element of `Kind` reads as. */
export type ReadAs<Kind> = Extract<Derived, { readonly kind: Kind }>;

/** The elements of `kinds` among `elements` as `engine` reads them, each by id, in their order:
 * none where there are none or the engine refuses. */
export function readKinds<Kind extends ElementKind & Derived["kind"]>(
  engine: Pick<Engine, "read">,
  elements: readonly Element[],
  kinds: readonly Kind[],
): readonly (readonly [Id, ReadAs<Kind>])[] {
  const wanted: ReadonlySet<string> = new Set(kinds);
  const ids = elements.flatMap(({ id, kind }) => (wanted.has(kind) ? [id] : []));
  const reading = ids.length === 0 ? undefined : engine.read(ids);

  if (reading === undefined || "refused" in reading) return [];

  const isOf = (value: Derived | undefined): value is ReadAs<Kind> =>
    value !== undefined && wanted.has(value.kind);

  return ids.flatMap((id) => {
    const value = reading.derived.get(id);

    return isOf(value) ? [[id, value] as const] : [];
  });
}
