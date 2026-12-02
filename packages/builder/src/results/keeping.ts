// The Workers' layers across sessions (ADR 37, #999): handed back before the first run, so an
// unchanged plant computes nothing afresh, and stored after each year that lands. The shading
// table is stored once, from the first Worker; each Worker's years under its slot of the pool.
import type { Pool } from "./pool.ts";
import { NO_YEARS } from "./protocol.ts";
import type { Solo } from "./solo.ts";
import type { Layers } from "./store.ts";

export class Keeping {
  readonly #layers: Readonly<Layers>;
  readonly #pool: Readonly<Pool>;
  readonly #size: number;

  constructor(layers: Readonly<Layers>, pool: Readonly<Pool>, size: number) {
    this.#layers = layers;
    this.#pool = pool;
    this.#size = size;
  }

  /** Hands each Worker what a session before kept, after the scene they were sent. */
  async restore(solo: Readonly<Solo>): Promise<void> {
    await this.#layers.open();

    const table = await this.#layers.read("table");

    if (table === undefined) return;

    const years = await Promise.all(
      Array.from({ length: this.#size }, (_, k) => this.#layers.read(this.#slot(k))),
    );

    for (const [k, kept] of years.entries()) this.#pool.keep(k, { table, years: kept ?? NO_YEARS });

    solo.keep({ table, years: NO_YEARS });
  }

  /** Stores what each Worker keeps now. */
  async store(): Promise<void> {
    const kept = await this.#pool.kept();
    const [first] = kept;

    if (first === undefined) return;

    await Promise.all([
      this.#layers.write("table", first.table),
      ...kept.map(({ years }, k) => this.#layers.write(this.#slot(k), years)),
    ]);
  }

  #slot(k: number): string {
    return `years/${String(this.#size)}/${String(k)}`;
  }
}
