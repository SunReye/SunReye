// The geometry engine's document in the PV layout (ADR 30): the editor's Save.
import { refusal, type Client, type Problem } from "./client";
import type { Layout } from "@sunreye/scene";
import type { components } from "./schema";

/** The engine's document and the instant it applies from, RFC 3339. */
export interface DocumentVersion {
  readonly document: string;
  readonly appliesFrom: string;
}

export interface LayoutDocument {
  /**
   * Writes the engine's document as the layout from an instant on; admin only. The layout route
   * sets every member, so the strings, the old builder's scene and the types go back as the
   * layout in force has them; one that cannot be read is not written over.
   */
  saveDocument(version: DocumentVersion): Promise<Layout | Problem>;
}

export function layoutDocument(client: Client): LayoutDocument {
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the generated body, sent as it is.
  const put = async (body: components["schemas"]["LayoutChange"]): Promise<Layout | Problem> => {
    const { data, error, response } = await client.PUT("/api/v1/layout", { body });

    return data ?? refusal(error, response.status);
  };

  return {
    saveDocument: async (version) => {
      const { data, error, response } = await client.GET("/api/v1/layout");

      if (data !== undefined) {
        const { strings, scene = null, inverterTypes = {}, batteryTypes = {} } = data;

        return put({ ...version, strings, scene, inverterTypes, batteryTypes });
      }

      const unread = refusal(error, response.status);

      return unread.problem === "layout.none" ? put({ ...version, strings: [] }) : unread;
    },
  };
}
