// The occlusion bakes (ADR 35 Occlusion bake): 8-bit grey PNGs, a scene's named by its key and a
// car body's by the body's id (ADR 35 *Cars*).
import { refusal, type Client, type Problem, type ProblemDetails } from "./client";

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

/** The request body of a PNG, its bytes as they are. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
const asPng = (png: Uint8Array) => ({
  // The generated type is the bytes' schema; the body crosses unchanged.
  body: [],
  bodySerializer: () => png,
  headers: { "content-type": "image/png" },
});

/** A PUT's answer: none where stored, else why not. */
const stored = ({
  error,
  response,
}: {
  readonly error?: ProblemDetails | string;
  readonly response: Response;
}): Problem | undefined => (response.ok ? undefined : refusal(error ?? "", response.status));

/** A GET's answer: the bytes, else why not. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the bytes as fetch read them.
const read = ({
  data,
  error,
  response,
}: {
  readonly data?: ArrayBuffer;
  readonly error?: ProblemDetails | string;
  readonly response: Response;
}): ArrayBuffer | Problem => data ?? refusal(error ?? "", response.status);

export function occlusionBakes(client: Client): OcclusionBakes {
  return {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
    uploadOcclusionBake: async (key, png) =>
      stored(
        await client.PUT("/api/v1/occlusion-bakes/{key}", {
          params: { path: { key } },
          ...asPng(png),
        }),
      ),
    occlusionBake: async (key) =>
      read(
        await client.GET("/api/v1/occlusion-bakes/{key}", {
          params: { path: { key } },
          parseAs: "arrayBuffer",
        }),
      ),
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
    uploadBodyBake: async (id, png) =>
      stored(
        await client.PUT("/api/v1/car-bodies/{id}/occlusion-bake", {
          params: { path: { id } },
          ...asPng(png),
        }),
      ),
    bodyBake: async (id) =>
      read(
        await client.GET("/api/v1/car-bodies/{id}/occlusion-bake", {
          params: { path: { id } },
          parseAs: "arrayBuffer",
        }),
      ),
  };
}

/** The bakes a builder keeps through `get` and `put`, by key or body id: whether one is stored,
 * and storing one, a refusal thrown. */
export const bakesThrough = (
  get: (id: string) => Promise<ArrayBuffer | Problem>,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
  put: (id: string, png: Uint8Array) => Promise<Problem | undefined>,
) => ({
  has: async (id: string): Promise<boolean> => {
    const answer = await get(id);

    if (!("problem" in answer)) return true;

    if (answer.problem === "bake.none") return false;

    throw new Error(answer.problem);
  },
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- fetch sends the bytes as they are.
  put: async (id: string, png: Uint8Array): Promise<void> => {
    const refused = await put(id, png);

    if (refused !== undefined) throw new Error(refused.problem);
  },
});
