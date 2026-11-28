// What a Duplicate copies of the selection (ADR 31 *Duplicate*, #936): a part is copied with its
// whole building, unless it stands on a roof face, a dormer, which is copied as a part. The
// engine's list names each part's building and standing.
import type { Id } from "@sunreye/scene";
import type { Picked } from "./filter.ts";
import type { Known } from "./known.ts";

/** `selection` as a Duplicate copies it: each part on the ground or at a height by its building,
 * once for all its parts; a part the list does not hold stays itself. */
export function wholesOf(
  selection: readonly Picked[],
  known: Pick<Known, "elementOf">,
): readonly Picked[] {
  const wholes = new Map<Id, Picked>();

  for (const picked of selection) {
    const part = picked.kind === "part" ? known.elementOf(picked.id) : undefined;
    const standing = part?.standing;
    const onFace = standing instanceof Object && "face" in standing;

    const whole: Picked =
      part === undefined || onFace ? picked : { id: part.building, kind: "building" };

    wholes.set(whole.id, whole);
  }

  return [...wholes.values()];
}
