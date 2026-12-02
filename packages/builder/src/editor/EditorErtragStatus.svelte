<!--
  Where the Ertrag level's results stand (ADR 37, #1000): failed, the host's note where it has no
  run, "wird berechnet" before the first answer of results the host runs, "veraltet" while edits
  have come since, or a refusal of the scene with its reason; its ids are drawn red (`year-red.ts`).
-->
<script lang="ts">
  import type { State } from "../results/service.ts";
  import { m } from "../paraglide/messages.js";
  import { ertragNoteOf } from "./ertrag-note.ts";
  import { worded } from "./words.ts";

  let { results }: { results: Omit<State, "maps"> | undefined } = $props();

  /** Why the host has no run, in its words: no location, the typical year still made. */
  const note = $derived(ertragNoteOf());
  const year = $derived(results?.year);
</script>

{#if results?.failed !== undefined}
  <p class="px-1 text-sm text-destructive" role="alert">{m.editor_ertrag_failed()}</p>
{:else if year === undefined && note !== undefined}
  <p class="px-1 text-sm text-muted-foreground">{note}</p>
{:else if year === undefined}
  {#if results !== undefined}
    <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_computing()}</p>
  {/if}
{:else if year.stale}
  <p class="px-1 text-sm text-muted-foreground" role="status">{m.editor_ertrag_stale()}</p>
{/if}
{#if year !== undefined && "refused" in year.answer}
  <p class="px-1 text-sm text-muted-foreground">{m.editor_ertrag_refused()}</p>
  <p class="px-1 text-sm text-muted-foreground">{worded(year.answer.refused.code)}</p>
{/if}
