// A promise's answer as state (svelte-core-bestpractices: no state written from an effect), made
// in a `$derived` of what it reads: the latest read's answer shows, and an older one landing late
// never overwrites it.
import { flushSync } from "svelte";
import { expect, test } from "vitest";
import { Settled } from "./settled.svelte.ts";

test("a read shows its first value until its answer lands", async () => {
  const { promise, resolve } = Promise.withResolvers<string>();
  const held = new Settled(promise, "none");

  expect(held.current).toBe("none");

  resolve("read");
  await promise;

  expect(held.current).toBe("read");
});

test("derived from what it reads, an older answer landing after a newer one never shows", async () => {
  const older = Promise.withResolvers<string>();
  const newer = Promise.withResolvers<string>();
  let asked = $state(older.promise);
  let shown = "";

  // As a template reads it: from an effect, so the derived holds its instance between reads.
  const stop = $effect.root(() => {
    const held = $derived(new Settled(asked, "none"));

    $effect(() => {
      shown = held.current;
    });
  });

  flushSync();

  expect(shown).toBe("none");

  asked = newer.promise;
  newer.resolve("newer");
  await newer.promise;
  flushSync();

  expect(shown).toBe("newer");

  older.resolve("older");
  await older.promise;
  flushSync();

  expect(shown).toBe("newer");

  stop();
});
