// The elements the engine's answers named (#923, #924), by id only: the editor keeps no index of
// the scene's geometry. The box looks among the parts and faces; a refusal's buildings and parts,
// which have no mesh of their own, are drawn red with the meshes read before a drag, as the
// engine refuses every read during one; its faces and walls are their own meshes.
import type { Answer, Engine, Id } from "@sunreye/scene";

export class Known {
  /** The buildings and parts named. A building is the one element without a value. */
  readonly #owners = new Set<Id>();
  /** The buildings named: the elements created without a value. */
  readonly #buildings = new Set<Id>();
  /** The parts and faces named, for the box. */
  readonly #boxable = new Map<Id, "part" | "face">();
  /** The faces and walls named: each is drawn with the mesh under its own id. */
  readonly #meshed = new Set<Id>();
  /** Each owner's meshes, read before the drag under way. */
  #read: ReadonlyMap<Id, readonly Id[]> | undefined;

  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays.
  learn({ created, deleted, changed }: Answer): void {
    for (const id of deleted) this.#forget(id);

    for (const id of changed.meshes.keys()) this.#meshed.add(id);

    for (const id of created) {
      if (changed.derived.has(id)) continue;

      this.#owners.add(id);
      this.#buildings.add(id);
    }

    for (const [id, { kind }] of changed.derived) this.#named(id, kind);
  }

  /** An element an answer named with its kind: a part is an owner, a part or a face boxable. */
  #named(id: Id, kind: string): void {
    if (kind === "part") this.#owners.add(id);

    if (kind === "part" || kind === "face") this.#boxable.set(id, kind);
  }

  #forget(id: Id): void {
    this.#owners.delete(id);
    this.#buildings.delete(id);
    this.#boxable.delete(id);
    this.#meshed.delete(id);
  }

  /** The building `id` is, or is a part of: no answer names a part's building, so each building
   * named is read until one holds it. */
  buildingOf(engine: Pick<Engine, "read">, id: Id): Id | undefined {
    for (const building of this.#buildings) {
      const reading = building === id ? undefined : engine.read([building]);

      if (reading === undefined || (!("refused" in reading) && reading.derived.has(id)))
        return building;
    }

    return undefined;
  }

  /** The buildings named. */
  buildings(): Id[] {
    return [...this.#owners].filter((id) => this.#boxable.get(id) !== "part");
  }

  /** The parts or the faces named. */
  boxable(kind: "part" | "face"): Id[] {
    const ids: Id[] = [];

    for (const [id, each] of this.#boxable) if (each === kind) ids.push(id);

    return ids;
  }

  /** The easternmost point of every building named, read; none without a building. */
  eastOf(engine: Pick<Engine, "read">): number | undefined {
    const reading = this.#buildings.size === 0 ? undefined : engine.read([...this.#buildings]);

    if (reading === undefined || "refused" in reading) return undefined;

    const xs = [...reading.derived.values()].flatMap((value) =>
      value.kind === "point" ? [value.x] : [],
    );

    return xs.length === 0 ? undefined : Math.max(...xs);
  }

  /** Reads what each owner is drawn with, before a drag. */
  prepare(engine: Pick<Engine, "read">): void {
    const read = new Map<Id, readonly Id[]>();

    for (const id of this.#owners) {
      const reading = engine.read([id]);

      if (!("refused" in reading)) read.set(id, [...reading.meshes.keys()]);
    }

    this.#read = read;
  }

  /** The drag ended: reads answer again. */
  ended(): void {
    this.#read = undefined;
  }

  /** The meshes `ids` are drawn with, during a drag; none outside one. */
  meshesOf(ids: readonly Id[]): readonly Id[] | undefined {
    const read = this.#read;
    const own = (id: Id): readonly Id[] => (this.#meshed.has(id) ? [id] : []);

    return (
      read && [...new Set(ids.flatMap((id) => read.get(id) ?? own(id)))].toSorted((a, b) => a - b)
    );
  }
}
