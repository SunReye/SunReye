// The occlusion bakes (ADR 35 Occlusion bake): 8-bit grey PNGs, a scene's named by its key and a
// car body's by the body's id (ADR 35 *Cars*).
import { refusal, type Client, type Problem } from "./client";

export interface OcclusionBakes {
  /** Stores `png` as the bake of `key`, the bytes as they are; why not, where refused. Admin only. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
  uploadOcclusionBake(key: string, png: Uint8Array): Promise<Problem | undefined>;
  /** The bake stored for `key`; `bake.none` where there is none. */
  occlusionBake(key: string): Promise<ArrayBuffer | Problem>;
  /** Stores `png` as the bake of the uploaded body `id`; why not, where refused. Admin only. */
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
  uploadBodyBake(id: string, png: Uint8Array): Promise<Problem | undefined>;
  /** The bake stored for the body `id`; `bake.none` where there is none. */
  bodyBake(id: string): Promise<ArrayBuffer | Problem>;
}

export function occlusionBakes(client: Client): OcclusionBakes {
  return {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
    uploadOcclusionBake: async (key, png) => {
      const { error, response } = await client.PUT("/api/v1/occlusion-bakes/{key}", {
        params: { path: { key } },
        // The generated type is the bytes' schema; the body crosses unchanged.
        body: [],
        bodySerializer: () => png,
        headers: { "content-type": "image/png" },
      });

      return response.ok ? undefined : refusal(error ?? "", response.status);
    },
    occlusionBake: async (key) => {
      const { data, error, response } = await client.GET("/api/v1/occlusion-bakes/{key}", {
        params: { path: { key } },
        parseAs: "arrayBuffer",
      });

      return data ?? refusal(error, response.status);
    },
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
    uploadBodyBake: async (id, png) => {
      const { error, response } = await client.PUT("/api/v1/car-bodies/{id}/occlusion-bake", {
        params: { path: { id } },
        // The generated type is the bytes' schema; the body crosses unchanged.
        body: [],
        bodySerializer: () => png,
        headers: { "content-type": "image/png" },
      });

      return response.ok ? undefined : refusal(error ?? "", response.status);
    },
    bodyBake: async (id) => {
      const { data, error, response } = await client.GET("/api/v1/car-bodies/{id}/occlusion-bake", {
        params: { path: { id } },
        parseAs: "arrayBuffer",
      });

      return data ?? refusal(error, response.status);
    },
  };
}
