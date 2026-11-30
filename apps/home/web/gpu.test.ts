/// <reference types="bun" />
import { expect, test } from "bun:test";
import { launchOptions, renderer } from "./gpu.ts";

test("the tests draw on the GPU when a render node is accessible, unless SUNREYE_GL=software asks otherwise", () => {
  expect(renderer({}, true)).toBe("gpu");
  expect(renderer({ SUNREYE_GL: "gpu" }, true)).toBe("gpu");
  expect(renderer({ SUNREYE_GL: "software" }, true)).toBe("software");
});

test("a machine without an accessible render node draws in software even when asked for the GPU", () => {
  expect(renderer({}, false)).toBe("software");
  expect(renderer({ SUNREYE_GL: "gpu" }, false)).toBe("software");
});

test("the GPU is Chromium's new headless with ANGLE on EGL; software keeps Playwright's default", () => {
  expect(launchOptions("gpu")).toEqual({
    channel: "chromium",
    args: ["--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist"],
  });
  expect(launchOptions("software")).toEqual({});
});
