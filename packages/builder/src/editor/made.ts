// What a drag's previews made and still show (#957): a refused preview draws it red, as Lay row's
// row that stays when the next module would not fit.
import type { Answer, Id } from "@sunreye/scene";

export class Made {
  #ids = new Set<Id>();

  get ids(): readonly Id[] {
    return [...this.#ids];
  }

  /** A preview shown: what it made added, what it deleted dropped. */
  shown({ created, deleted }: Pick<Answer, "created" | "deleted">): void {
    this.#ids = new Set([...this.#ids, ...created].filter((id) => !deleted.includes(id)));
  }

  /** The drag ended: what it made, forgotten here. */
  ended(): ReadonlySet<Id> {
    const ids = this.#ids;

    this.#ids = new Set();

    return ids;
  }
}
