import { expect, test } from "bun:test";
import { extractGlobs, extractImports } from "./reachable.ts";
import { buildImportGraph } from "./reachable-fs.ts";

test("extractImports finds static, side-effect, dynamic, and CSS imports", () => {
  const source = [
    'import Foo from "./foo.svelte";',
    'export { bar } from "../bar.ts";',
    'import "@sunreye/tokens/glass.css";',
    'const lazy = () => import("#lib/scene/stage.ts");',
    '@import "./theme.css";',
  ].join("\n");

  expect(extractImports(source)).toEqual([
    "./foo.svelte",
    "../bar.ts",
    "@sunreye/tokens/glass.css",
    "#lib/scene/stage.ts",
    "./theme.css",
  ]);
});

test("extractGlobs finds import.meta.glob patterns, one or several", () => {
  const source = [
    'const a = import.meta.glob<{ default: C }>("./sections/*.svelte", { eager: true });',
    'const b = import.meta.glob(["../ui/*/index.ts", "../../x/*/index.ts"]);',
  ].join("\n");

  expect(extractGlobs(source)).toEqual([
    "./sections/*.svelte",
    "../ui/*/index.ts",
    "../../x/*/index.ts",
  ]);
});

test("the filesystem adapter reads this workspace's web import graph", () => {
  const { imports } = buildImportGraph(new URL("..", import.meta.url).pathname);

  expect(Object.keys(imports).length).toBeGreaterThan(100);
  // Through `import.meta.glob`.
  expect(imports["apps/home/web/src/lib/gallery/Gallery.svelte"]).toContain(
    "apps/home/web/src/lib/gallery/sections/Buttons.svelte",
  );
});
