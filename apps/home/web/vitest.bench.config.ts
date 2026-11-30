// The editor's drag-frame benchmark (#930), a vitest of its own so no gate step runs it:
// `bun run bench:editor`. The app's config with the benchmark as its one file, in the scene
// project's setup.
import { defineConfig } from "vitest/config";
import base from "./vite.config.ts";

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    browser: {
      ...base.test?.browser,
      instances: [
        {
          browser: "chromium",
          name: "bench",
          include: ["src/lib/editor/drag.bench.ts"],
          provide: { scene: true },
        },
      ],
    },
  },
});
