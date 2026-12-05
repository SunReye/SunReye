// What Resize and Edit shape stand their handles on (ADR 31, #925): the engine's reading of the
// one selected object and of its building, kept only while it is selected. During a drag the
// engine refuses reads, so each preview's answer is folded in: the handles follow the shape.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Answer, Engine, Id, Reading } from "@sunreye/scene";

export interface Stood {
  /** The building sized: the selected one, or the selected part's. */
  readonly building: Id;
  /** Everything of the building: how far it reaches is measured over all its points. */
  readonly all: Reading;
  /** Each part of what is selected, read alone: its faces, its walls and its wall line. */
  readonly parts: ReadonlyMap<Id, Reading>;
  /** The building itself is selected: its lines without a part are its shape too. */
  readonly whole: boolean;
  /** The parts read that stand on a roof face, as a dormer: their wall line sizes no building. */
  readonly onFace: ReadonlySet<Id>;
}

/** The reading of `id`, a building or a part of `building`; none where the engine reads neither.
 * `onFace` tells a part standing on a roof face. */
export function stoodOn(
  engine: Pick<Engine, "read">,
  building: Id,
  id: Id,
  onFace: (part: Id) => boolean,
): Stood | undefined {
  const all = engine.read([building]);
  const own = id === building ? all : engine.read([id]);

  if ("refused" in all || "refused" in own) return undefined;

  const parts = new Map<Id, Reading>();

  for (const [part, value] of own.derived) {
    const reading = value.kind === "part" ? engine.read([part]) : undefined;

    if (reading !== undefined && !("refused" in reading)) parts.set(part, reading);
  }

  const riding = new Set([...parts.keys()].filter((part) => onFace(part)));

  return { building, all, parts, whole: id === building, onFace: riding };
}

/** `kept` with what `changed` says of the elements it holds, less those `deleted`. */
function merged<Value>(
  kept: ReadonlyMap<Id, Value>,
  changed: ReadonlyMap<Id, Value>,
  deleted: readonly Id[],
): ReadonlyMap<Id, Value> {
  const now = new Map(kept);

  for (const [id, value] of changed) if (now.has(id)) now.set(id, value);

  for (const id of deleted) now.delete(id);

  return now;
}

const told = (reading: Reading, { changed, deleted }: Answer): Reading => ({
  meshes: merged(reading.meshes, changed.meshes, deleted),
  derived: merged(reading.derived, changed.derived, deleted),
});

/** `stood` as a preview's `answer` leaves it. */
export const folded = (stood: Stood, answer: Answer): Stood => ({
  ...stood,
  all: told(stood.all, answer),
  parts: new Map([...stood.parts].map(([part, reading]) => [part, told(reading, answer)])),
});
