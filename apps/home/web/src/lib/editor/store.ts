// The editor's store as Home answers it (ADR 25): a Save is one layout version written through the
// core's layout route (ADR 9), answered with the day it applies from and its warnings in words;
// the scene's occlusion bakes go to the core's bake route by key (ADR 35).
import type { Kept, Store } from "@sunreye/builder/editor";
import type { Core } from "../api/core.ts";
import type { Layout } from "@sunreye/scene";
import { m } from "../paraglide/messages.js";

/** A layout's warnings, each with its string's name. */
const warningsOf = ({ strings, warnings }: Layout): Kept["warnings"] =>
  warnings.map((warning) =>
    m.editor_cold_voltage({
      name: strings.find(({ id }) => id === warning.string)?.name ?? String(warning.string),
      voltage: Math.round(warning.openCircuitVoltage),
      limit: Math.round(warning.maxInputVoltage),
    }),
  );

/** Where the editor keeps its layout: `core`. */
export function homeStore(
  core: Pick<Core, "saveDocument" | "occlusionBake" | "uploadOcclusionBake">,
): Store {
  return {
    bakes: {
      has: async (key) => !("problem" in (await core.occlusionBake(key))),
      put: async (key, png) => {
        const put = await core.uploadOcclusionBake(key, png);

        if (put !== undefined) throw new Error(put.problem);
      },
    },
    save: async (version) => {
      const saved = await core.saveDocument(version);

      return "problem" in saved
        ? { problem: saved.problem, ...(saved.ids !== undefined && { modules: saved.ids }) }
        : { appliesFrom: saved.appliesFrom, warnings: warningsOf(saved) };
    },
  };
}
