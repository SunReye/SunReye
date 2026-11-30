// The pre-commit hook (ADR 13): format and lint of what a commit stages, so a commit waits
// seconds. Types, builds and tests are the ticket's `cargo test -p`, its component tests and
// `bun test --changed` before it merges, and the gate's. In a merge only what the merge resolved
// counts: the files that differ from both parents.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runGate, web, type Step } from "./gate.ts";

const FORMATTED = /\.(?:svelte|[cm]?[jt]s|json|jsonc|md|css|ya?ml|toml|html)$/u;
const LINTED = /\.(?:svelte|[cm]?[jt]s)$/u;

const CRATE = /^(crates\/[^/]+|apps\/home\/core|packages\/catalogue)\/(?:.*\.rs|Cargo\.toml)$/u;

const packages = (names: readonly string[]) => names.flatMap((name) => ["-p", name]);

export interface Staged {
  /** The staged paths, relative to the root. */
  readonly files: readonly string[];
  /** The package name of a crate's directory. */
  readonly crateName: (dir: string) => string;
}

const OXLINT_CMD = [
  "oxlint",
  "-c",
  ".oxlintrc.base.json",
  "--deny-warnings",
  "--no-error-on-unmatched-pattern",
] as const;

/** The hook's steps for what is staged; none when nothing is. */
export function hookSteps(staged: Readonly<Staged>): readonly Step[] {
  const { files } = staged;

  if (files.length === 0) return [];

  const formatted = files.filter((file) => FORMATTED.test(file));
  const linted = files.filter((file) => LINTED.test(file));

  const crates = [
    ...new Set(
      files.flatMap((file) => CRATE.exec(file)?.[1] ?? []).map((dir) => staged.crateName(dir)),
    ),
  ].toSorted();

  return [
    // Generates apps/home/web/.svelte-kit, which oxlint's type-aware mode reads.
    ...(linted.length > 0 ? [{ run: [...web, "sync"] }] : []),
    ...(formatted.length > 0
      ? [{ run: ["rsvelte", "format", "--check", "--no-error-on-unmatched-pattern", ...formatted] }]
      : []),
    ...(crates.length > 0 ? [{ run: ["cargo", "fmt", "--check", ...packages(crates)] }] : []),
    ...(linted.length > 0 ? [{ run: [...OXLINT_CMD, ...linted] }] : []),
  ];
}

const root = new URL("..", import.meta.url).pathname;

function git(...args: readonly string[]): string[] {
  const run = Bun.spawnSync(["git", ...args], { cwd: root });

  return new TextDecoder().decode(run.stdout).split("\0").filter(Boolean);
}

function stagedFiles(): string[] {
  const against = (parent: string) =>
    git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z", parent);

  if (git("rev-parse", "-q", "--verify", "MERGE_HEAD").length === 0) return against("HEAD");

  const theirs = new Set(against("MERGE_HEAD"));

  return against("HEAD").filter((file) => theirs.has(file));
}

function crateName(dir: string): string {
  const manifest = readFileSync(join(root, dir, "Cargo.toml"), "utf8");

  return /^name\s*=\s*"([^"]+)"/mu.exec(manifest)?.[1] ?? dir;
}

if (import.meta.main) {
  const steps = hookSteps({ files: stagedFiles(), crateName });

  if (steps.length === 0) process.stderr.write("hook: nothing staged to check\n");

  const code = await runGate(steps);

  process.stderr.write(
    code === 0 ? "\n✓ hook green\n" : `\n✗ hook red: the last step exited ${code}\n`,
  );
  process.exitCode = code;
}
