import { expect, test } from "bun:test";
import { hookSteps, type Staged } from "./hook.ts";

function staged(files: readonly string[]): Staged {
  return { files, crateName: (dir) => `name-of-${dir}` };
}

const commands = (files: readonly string[]) =>
  hookSteps(staged(files)).map((step) => step.run.join(" "));

test("nothing staged runs nothing", () => {
  expect(hookSteps(staged([]))).toEqual([]);
});

test("format and lint read only the staged files", () => {
  const run = commands(["apps/home/web/src/a.svelte", "packages/sdk/src/b.ts", "README.md"]);

  expect(run).toContain(
    "rsvelte format --check --no-error-on-unmatched-pattern apps/home/web/src/a.svelte packages/sdk/src/b.ts README.md",
  );
  expect(run).toContain(
    "oxlint -c .oxlintrc.base.json --deny-warnings --no-error-on-unmatched-pattern apps/home/web/src/a.svelte packages/sdk/src/b.ts",
  );
});

test("a staged crate is format-checked alone, the core's included", () => {
  const steps = hookSteps({
    files: ["crates/pv/src/lib.rs", "apps/home/core/src/main.rs", "packages/catalogue/src/lib.rs"],
    crateName: (dir) => `name-of-${dir}`,
  });

  expect(steps.map((step) => step.run.join(" "))).toContain(
    "cargo fmt --check -p name-of-apps/home/core -p name-of-crates/pv -p name-of-packages/catalogue",
  );
});

test("without a staged crate no cargo runs", () => {
  expect(commands(["packages/sdk/src/b.ts"]).filter((run) => run.startsWith("cargo"))).toEqual([]);
});

test("the hook only formats and lints: no types, builds or tests", () => {
  const run = commands(["crates/pv/src/lib.rs", "apps/home/web/src/a.svelte", "packages/sdk/b.ts"]);

  for (const command of run)
    expect(command).toMatch(
      /^(?:rsvelte format|cargo fmt|oxlint|bun run --cwd apps\/home\/web sync)/u,
    );
});
