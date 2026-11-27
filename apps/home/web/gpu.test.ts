/// <reference types="bun" />
import { expect, test } from "bun:test";
import { launchOptions, renderer } from "./gpu.ts";

test("the tests draw in software unless SUNREYE_GL=gpu asks", () => {
  expect(renderer({}, true)).toBe("software");
  expect(renderer({ SUNREYE_GL: "software" }, true)).toBe("software");
  expect(renderer({ SUNREYE_GL: "gpu" }, true)).toBe("gpu");
});

test("a machine without a render node draws in software even when asked for the GPU", () => {
  expect(renderer({ SUNREYE_GL: "gpu" }, false)).toBe("software");
});

test("the GPU is Chromium's new headless with ANGLE on EGL; software keeps Playwright's default", () => {
  expect(launchOptions("gpu")).toEqual({
    channel: "chromium",
    args: ["--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist"],
  });
  expect(launchOptions("software")).toEqual({});
});
