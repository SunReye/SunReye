// The interactive scene bake after a Save (ADR 35 *Who bakes*, #1052): asks once the saved scene
// lacks a bake on a GPU browser, drives the pass progress on Yes, and stops between passes on
// Abbrechen without uploading anything.
import type { Baker } from "./baker.ts";

/** What the bake prompt shows: asking, baking with pass progress, or idle (`undefined`). */
export type BakeState =
  | { readonly state: "asking" }
  | { readonly state: "baking"; readonly done: number; readonly total: number };

export class BakePrompt {
  readonly #baker: Pick<Baker, "needs" | "run">;
  readonly #listeners = new Set<(state: BakeState | undefined) => void>();
  #state: BakeState | undefined;
  #pendingKey: string | undefined;
  #token = 0;
  #controller: AbortController | undefined;
  #stopped = false;

  constructor(baker: Pick<Baker, "needs" | "run">) {
    this.#baker = baker;
  }

  get state(): BakeState | undefined {
    return this.#state;
  }

  /** Tells `listener` each state change; the answer stops it. */
  listen(listener: (state: BakeState | undefined) => void): () => void {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Offers to bake a saved scene if a GPU browser has no bake for `key` on the core yet. */
  async offer(key: string): Promise<void> {
    if (this.#stopped || this.#state?.state === "baking") return;

    const token = ++this.#token;
    const needed = await this.#baker.needs(key);

    if (this.#stopped || token !== this.#token || !needed) return;

    this.#pendingKey = key;
    this.#set({ state: "asking" });
  }

  /** Accepts the ask and bakes on the shared GPU queue until done, cancelled or failed. */
  async accept(): Promise<void> {
    if (this.#state?.state !== "asking" || this.#pendingKey === undefined) return;

    const key = this.#pendingKey;
    const controller = new AbortController();

    this.#controller = controller;
    this.#set({ state: "baking", done: 0, total: 0 });

    try {
      await this.#baker.run(key, {
        signal: controller.signal,
        onProgress: ({ done, total }) => {
          if (this.#controller === controller && !controller.signal.aborted)
            this.#set({ state: "baking", done, total });
        },
      });
    } finally {
      if (this.#controller === controller) {
        this.#controller = undefined;
        this.#pendingKey = undefined;
        this.#set();
      }
    }
  }

  /** Declines the ask: closes without baking or uploading. */
  decline(): void {
    if (this.#state?.state !== "asking") return;

    this.#token += 1;
    this.#pendingKey = undefined;
    this.#set();
  }

  /** Cancels a running bake between passes: closes immediately and uploads nothing. */
  cancel(): void {
    this.#token += 1;
    const controller = this.#controller;

    this.#controller = undefined;
    this.#pendingKey = undefined;
    this.#set();
    controller?.abort();
  }

  /** Stops the prompt when the editor unmounts: ignores pending checks and aborts any bake. */
  stop(): void {
    this.#stopped = true;
    this.cancel();
  }

  #set(next?: BakeState): void {
    if (this.#state === next) return;

    this.#state = next;

    for (const listener of this.#listeners) listener(next);
  }
}
