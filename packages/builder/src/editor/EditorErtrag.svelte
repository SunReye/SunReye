<!--
  The Ertrag level's page (ADR 31, ADR 37, #1000): the page's results as they stand, marked
  "veraltet" while edits have come since, and "wird berechnet" before the first answer.
-->
<script lang="ts">
  import type { State } from "../results/service.ts";
  import { m } from "../paraglide/messages.js";

  let { results }: { results: State | undefined } = $props();

  const year = $derived(results?.year);
</script>

{#if results?.failed !== undefined}
  <p class="px-1 text-sm text-destructive" role="alert">{m.editor_ertrag_failed()}</p>
{:else if year === undefined}
  <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_computing()}</p>
{:else if year.stale}
  <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_stale()}</p>
{/if}
