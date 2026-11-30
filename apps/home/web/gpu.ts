import { accessSync, constants } from "node:fs";

/** The render node a container gets when its host's GPU is passed through. */
const RENDER_NODE = "/dev/dri/renderD128";

export type Renderer = "gpu" | "software";

function hasRenderNode(): boolean {
  try {
    accessSync(RENDER_NODE, constants.R_OK | constants.W_OK);

    return true;
  } catch {
    return false;
  }
}

/** What the scene component tests draw with: the GPU whenever the machine has an accessible render
 * node unless `SUNREYE_GL=software` asks for software. DOM tests always stay on software, and GPU
 * runs cap at two scene browsers so they never contend on one iGPU. An environment variable, so the
 * gate's per-file cache keys on it. */
export function renderer(
  env: Readonly<Record<string, string | undefined>>,
  renderNode = hasRenderNode(),
): Renderer {
  return env["SUNREYE_GL"] !== "software" && renderNode ? "gpu" : "software";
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
