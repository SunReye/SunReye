// The sun path's stored house (#1002): a Satteldach with four modules in a row on its south face.
import { openEngine } from "@sunreye/scene";
import { fetchWasm } from "@sunreye/builder/editor";
import { ROOF, TYPED, row } from "./modules.harness.ts";

const wasm = await fetchWasm();

/** A Satteldach with four modules in a row on its south face, which falls at 45° to z 8, y 3. */
export function house(): string {
  const engine = openEngine(wasm);

  for (const operation of [ROOF, TYPED, row([2, 6.5], [6, 6.5])]) {
    const answer = engine.apply(operation);

    if ("refused" in answer) throw new TypeError(answer.refused.code);
  }

  const document = engine.save();

  if (document instanceof Object) throw new TypeError(document.refused.code);

  return document;
}
