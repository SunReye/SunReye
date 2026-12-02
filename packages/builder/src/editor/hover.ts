// What the mouse is over (ADR 31 *Hover*, #1018): the object a click would pick, outlined faintly,
// and a chip naming it where it is another level's.
import type { Id, Reading } from "@sunreye/scene";
import type { Pixel } from "./camera.ts";
import type { Picked } from "./filter.ts";
import { outlinedIn, readOf, type Engines, type Hovered } from "./picking.ts";

export class Hover {
  #id: Id | undefined;
  #outline: readonly Id[] = [];
  #chip: Hovered | undefined;

  /** The meshes outlined faintly. */
  get outline(): readonly Id[] {
    return this.#outline;
  }

  get chip(): Hovered | undefined {
    return this.#chip;
  }

  /** The mouse came onto `picked` at `at`, `elsewhere` where a click there goes to another level,
   * or off everything. Answers whether what is shown changed. */
  over(
    engine: Pick<Engines, "read">,
    picked: Picked | undefined,
    elsewhere: boolean,
    at: Pixel,
  ): boolean {
    if (picked?.id === this.#id) return false;

    const ids = picked === undefined ? [] : [picked.id];
    const reading: Reading | undefined = readOf(engine, ids);
    const values = picked === undefined ? undefined : reading?.derived.get(picked.id);

    this.#id = picked?.id;
    this.#outline = outlinedIn(reading, ids);
    this.#chip =
      picked !== undefined && elsewhere
        ? { kind: picked.kind, at, ...(values !== undefined && { values }) }
        : undefined;

    return true;
  }

  /** Away from everything, or from `deleted` where it was over one of them. Answers whether it was
   * over anything that went. */
  away(deleted?: readonly Id[]): boolean {
    if (this.#id === undefined || (deleted !== undefined && !deleted.includes(this.#id)))
      return false;

    [this.#id, this.#outline, this.#chip] = [undefined, [], undefined];

    return true;
  }
}
