import { existsSync } from "node:fs";

/** The render node a container gets when its host's GPU is passed through. */
const RENDER_NODE = "/dev/dri/renderD128";

export type Renderer = "gpu" | "software";

/** Old-builder files with tests that hang on the GPU (cause not found; the failing tests wait for a
 * redraw that never comes): they draw in software until the old builder goes (#931). */
export const SOFTWARE_ONLY = [
  "src/lib/builder/trace-roof.svelte.test.ts",
  "src/lib/builder/phone.svelte.test.ts",
];

/** What the component tests draw with: the GPU only when `SUNREYE_GL=gpu` asks and the machine has
 * a render node, else software. Opt-in: six shards' browsers on one iGPU hung scene files together
 * for minutes (2026-11-27). An environment variable, so the gate's per-file cache keys on it. */
export function renderer(
  env: Readonly<Record<string, string | undefined>>,
  renderNode = existsSync(RENDER_NODE),
): Renderer {
  return env["SUNREYE_GL"] === "gpu" && renderNode ? "gpu" : "software";
}

/** Chromium's launch: headless Chromium draws WebGL in software (SwiftShader) unless told to use a
 * GPU, and the old headless shell hangs some scene tests on one, the new headless does not. */
export function launchOptions(drawn: Renderer): { channel?: string; args?: string[] } {
  return drawn === "gpu"
    ? {
        channel: "chromium",
        args: ["--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist"],
      }
    : {};
}
