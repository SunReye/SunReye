// The occlusion bake's report of a browser that draws in software (ADR 35 Occlusion bake): such a
// browser skips the bake, a real GPU of any speed bakes.
import { expect, test } from "bun:test";
import { inSoftware } from "./src/scene/quality.ts";

test("a software rasteriser is reported, so the caller skips the bake", () => {
  for (const gpu of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "llvmpipe (LLVM 19.1.7, 256 bits)",
    "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)",
    "Software Adapter",
  ])
    expect(inSoftware(gpu)).toBe(true);
});

test("a real GPU bakes, a slow one too, and so does one the browser does not name", () => {
  for (const gpu of [
    "ANGLE (Intel, Mesa Intel(R) UHD Graphics 770 (ADL-S GT1), OpenGL ES 3.2)",
    "Mali-T860",
    "PowerVR Rogue GE8320",
    null,
  ])
    expect(inSoftware(gpu)).toBe(false);
});
