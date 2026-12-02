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

/** A 32-bit FNV-1a of `bytes` from `basis`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the bytes are only read.
function fnv(bytes: Uint8Array, basis: number): string {
  let hash = basis;

  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01_00_01_93);

  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A short hash of the engine's WASM bytes: its build, as the layers' keys carry it. Not
 * `crypto.subtle`, which a browser withholds from a plain-http address such as Home's on the LAN:
 * the key names a cache, it guards nothing. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the bytes are only read.
export function buildOf(wasm: Uint8Array): string {
  return fnv(wasm, 0x81_1c_9d_c5) + fnv(wasm, 0x05_0c_5d_1f);
}
