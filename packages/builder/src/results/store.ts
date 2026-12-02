// Where the page keeps its engines' layers between sessions (ADR 37, #999): IndexedDB, or none
// where the browser has none. Each key carries the WASM build, so a new build reads nothing an
// older one wrote, and opening drops what other builds wrote. A cache only: never saved with the
// document, never sent to the core.

/** Bytes under keys, as IndexedDB keeps them. */
export interface Store {
  readonly read: (key: string) => Promise<Uint8Array | undefined>;
  readonly write: (key: string, bytes: Uint8Array) => Promise<void>;
  readonly keys: () => Promise<readonly string[]>;
  readonly remove: (key: string) => Promise<void>;
}

/** What one build of the engine kept, in `store`. */
export class Layers {
  readonly #store: Store;
  readonly #build: string;

  constructor(store: Store, build: string) {
    this.#store = store;
    this.#build = `${build}/`;
  }

  /** Drops what other builds kept. */
  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  async open(): Promise<void> {
    const keys = await this.#store.keys();

    await Promise.all(
      keys.filter((key) => !key.startsWith(this.#build)).map((key) => this.#store.remove(key)),
    );
  }

  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  read(name: string): Promise<Uint8Array | undefined> {
    return this.#store.read(this.#build + name);
  }

  // fallow-ignore-next-line unused-class-member -- `Keeping` calls it through its private field.
  async write(name: string, bytes: Uint8Array): Promise<void> {
    await this.#store.write(this.#build + name, bytes);
  }
}

/** A short hash of the engine's WASM bytes: its build, as the layers' keys carry it. */
export async function buildOf(wasm: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", wasm));

  return [...digest.subarray(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
