// SHA-256 without crypto.subtle, checked against Node's own over lengths around a block's edges.
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { sha256 } from "./src/scene/sha256.ts";

test("it is Node's SHA-256 for empty, short, block-edge and many-block inputs", () => {
  for (const length of [0, 3, 55, 56, 63, 64, 65, 119, 1000, 100_003]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 31 + 7) % 256);

    expect(sha256(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
  }
});
