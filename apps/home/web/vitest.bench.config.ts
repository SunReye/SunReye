// The editor's drag-frame benchmark (#930) and the rack field's (#987), a vitest of their own so
// no gate step runs them: `bun run bench:editor`, and `bun run bench:drag rack` for the rack
// field's. The app's config with the benchmarks as its files, in the scene project's setup.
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
          include: ["src/lib/editor/drag.bench.ts", "src/lib/editor/rack.bench.ts"],
          provide: { scene: true },
        },
      ],
    },
  },
});
