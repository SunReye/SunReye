<!--
  What stands on a building, of one kind (ADR 31 *Lists*, #1025): its openings by wall, each wall
  by the side it faces and its length, along it; its other kinds in one run.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import EditorListRow from "./EditorListRow.svelte";
  import type { Row } from "./listing.ts";
  import { walledOf, type Marked } from "./row-groups.ts";
  import { factWords, rowWords, wallWords } from "./row-words.ts";

  let {
    rows,
    marked,
    onselect,
    onhover,
  }: {
    rows: readonly Row[];
    /** The objects whose rows are marked. */
    marked: Marked;
    onselect: (id: Id) => void;
    onhover: (id: Id | undefined) => void;
  } = $props();

  /** The runs the rows stand in: one for each wall of openings, else all in one. */
  const runs = $derived(
    rows.some(({ wall }) => wall !== undefined)
      ? walledOf(rows).map(({ wall, rows: run }) => ({ title: wallWords(wall), rows: run }))
      : [{ title: undefined, rows }],
  );
</script>

{#snippet line(row: Row)}
  <EditorListRow
    label={rowWords(row)}
    fact={row.fact && factWords(row.fact)}
    marked={marked.includes(row.id)}
    onclick={() => {
      onselect(row.id);
    }}
    onhover={(over) => {
      onhover(over ? row.id : undefined);
    }}
  />
  {#if row.needsNewPlace === true}
    <p class="px-3 pb-1 text-xs text-warning">{m.editor_needs_new_place()}</p>
  {/if}
{/snippet}

<div class="flex flex-col gap-3">
  {#each runs as { title, rows: run } (run[0]?.id ?? "all")}
    <section class="flex flex-col gap-0.5" aria-label={title}>
      {#if title !== undefined}
        <h3 class="px-3 pt-1 text-xs font-medium text-muted-foreground">{title}</h3>
      {/if}
      {#each run as row (row.id)}
        {@render line(row)}
      {/each}
    </section>
  {/each}
</div>
