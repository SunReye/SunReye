// The editor's store as Home answers it (ADR 25): a Save is one layout version written through the
// core's layout route (ADR 9).
import type { Store } from "@sunreye/builder/editor";
import type { Core } from "../api/core.ts";

/** Where the editor keeps its layout: `core`. */
export function homeStore(core: Pick<Core, "saveDocument">): Store {
  return {
    save: async (version) => {
      const saved = await core.saveDocument(version);

      return "problem" in saved ? { problem: saved.problem } : "kept";
    },
  };
}
