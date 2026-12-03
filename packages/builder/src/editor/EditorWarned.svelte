<!--
  What the last step warned of an object, in words (ADR 35 *A warning*, #1028): under its row in a
  list and under its values on its page, nowhere else.
-->
<script lang="ts">
  import type { Id, Notice } from "@sunreye/scene";
  import { worded } from "./words.ts";

  let {
    warnings,
    ids,
    nested = false,
  }: {
    warnings: readonly Notice[];
    /** The object, or its row's objects: a warning naming one of them is its. */
    ids: readonly Id[];
    /** Set in as a nested row is. */
    nested?: boolean;
  } = $props();

  const lines = $derived([
    ...new Set(
      warnings
        .filter((warning) => warning.ids.some((id) => ids.includes(id)))
        .map(({ code }) => worded(code)),
    ),
  ]);
</script>

{#each lines as line (line)}
  <p aria-live="polite" class={["pb-1 text-xs text-warning", nested ? "px-6" : "px-3"]}>{line}</p>
{/each}
