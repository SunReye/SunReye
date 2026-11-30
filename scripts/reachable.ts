// Pure parts of the import graph the component cache keys on: the imports a source names and the
// reads no import names.

const IMPORT_RE =
  /(?:from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|(?:^|[;\n])\s*@?import\s+["']([^"']+)["'])/gu;

/** Extracts static, dynamic, side-effect, and CSS import specifiers from a source file. */
export function extractImports(source: string): string[] {
  const found: string[] = [];

  for (const match of source.matchAll(IMPORT_RE)) {
    const spec = match[1] ?? match[2] ?? match[3];

    if (spec !== undefined) found.push(spec);
  }

  return found;
}

/** Every web and package source's imports, and the sources the graph cannot follow. */
export interface ImportGraph {
  /** Each file's imports, repo-relative. */
  readonly imports: Readonly<Record<string, readonly string[]>>;
  /** Files that read others no import names: by a URL computed or resolved at run time. */
  readonly opaque: readonly string[];
}

const URL_RE = /new URL\(\s*["'](\.[^"']+)["']\s*,\s*import\.meta\.url\s*\)/gu;

/** Files named by a literal URL beside the source (`new URL("./x", import.meta.url)`). */
export function urlImports(source: string): string[] {
  const found: string[] = [];

  for (const [, path] of source.matchAll(URL_RE)) if (path !== undefined) found.push(path);

  return found;
}

/** Whether `source` reads a file by a URL it computes or resolves, which no import names. */
export function opaqueSource(source: string): boolean {
  return /import\.meta\.(?:url|resolve)\b/u.test(source.replaceAll(URL_RE, ""));
}

const GLOB_RE = /import\.meta\.glob(?:<[^>]*>)?\(\s*(\[[^\]]*\]|["'][^"']+["'])/gu;

/** The patterns of `import.meta.glob` calls, whose files a bundler imports though none is named. */
export function extractGlobs(source: string): string[] {
  const found: string[] = [];

  for (const [, patterns = ""] of source.matchAll(GLOB_RE)) {
    for (const [, pattern] of patterns.matchAll(/["']([^"']+)["']/gu))
      if (pattern !== undefined) found.push(pattern);
  }

  return found;
}

/**
 * What every component test reads besides its own imports (ADR 13): config, the page setup, the
 * messages, static assets, tokens, the lockfile and the runner. A change here keys them all.
 */
export const SHARED_WEB_INPUTS: readonly string[] = [
  "package.json",
  "bun.lock",
  "tsconfig.json",
  "apps/home/web/{package.json,tsconfig.json,components.json,vite.config.ts,svelte.config.js}",
  "apps/home/web/{browser-commands.ts,scene-tests.ts,touch-tests.ts}",
  "apps/home/web/src/{app.html,app.css,page.setup.ts}",
  "apps/home/web/{messages,static,project.inlang}/**",
  "packages/builder/{messages,project.inlang}/**",
  "packages/tokens/**",
  "packages/*/package.json",
  "scripts/{components,component-cache,reachable,reachable-fs}.ts",
];
