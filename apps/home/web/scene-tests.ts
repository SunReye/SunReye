// Component test files that draw the 3D scene, or a page that may: they run one at a time, after
// the rest (vite.config.ts), and the scene shards share them out by time (scripts/components.ts).
// A file elsewhere that draws with WebGL fails its test (page.setup.ts). That check runs with the
// test, so it cannot see a draw no test reaches, one after a file's last test, or one in a worker.
export const SCENE = [
  "src/lib/dashboard/Hero.svelte.test.ts",
  "src/lib/editor/**/*.svelte.test.ts",
  "src/lib/live/LiveFlow.svelte.test.ts",
  "src/lib/live/LiveScene.svelte.test.ts",
  "src/lib/scene/**/*.svelte.test.ts",
  // The layout step loads the editor.
  "src/lib/setup/LayoutStep.svelte.test.ts",
  "src/routes/builder/page.svelte.test.ts",
  "src/routes/onboarding.svelte.test.ts",
  "src/routes/page.svelte.test.ts",
  "src/routes/requests.svelte.test.ts",
];
