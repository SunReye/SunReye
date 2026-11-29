// The geometry engine's document in the PV layout (ADR 30): the editor's Save.
import { refusal, type Client, type Problem } from "./client";
import type { Layout } from "@sunreye/scene";

/** The engine's document and the instant it applies from, RFC 3339. */
export interface DocumentVersion {
  readonly document: string;
  readonly appliesFrom: string;
}

export interface LayoutDocument {
  /** Writes the engine's document as the layout's scene from an instant on; admin only. The
   * strings and the types in force then carry on. */
  saveDocument(version: DocumentVersion): Promise<Layout | Problem>;
}

export function layoutDocument(client: Client): LayoutDocument {
  return {
    saveDocument: async ({ document, appliesFrom }) => {
      const { data, error, response } = await client.PUT("/api/v1/layout", {
        body: { appliesFrom, document },
      });

      return data ?? refusal(error, response.status);
    },
  };
}
