// A scene stored as a document, for tests of both layers: no Bun, so a browser test may import it.
import { openEngine, type Engine, type Operation } from "@sunreye/scene";

/** The engine's scene as a document. */
export function saved(engine: Readonly<Engine>): string {
  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}

/** The document of an empty scene, opened on `wasm`, once `operations` ran, each as one step. */
export function documentFrom(
  wasm: Parameters<typeof openEngine>[0],
  ...operations: readonly Operation[]
): string {
  const engine = openEngine(wasm);

  for (const operation of operations) {
    const result = engine.apply(operation);

    if ("refused" in result) throw new Error(result.refused.code);
  }

  return saved(engine);
}
