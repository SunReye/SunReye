<!--
  A level's objects (ADR 31 *Lists*, #941): each building with what the level lists of it under
  it, on one surface. A row its filter picks selects its object as a click in the canvas would; a
  building the filter does not pick only heads its rows.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import * as Item from "@sunreye/ui/item";
  import DrillRow from "../components/drill-in/drill-row.svelte";
  import { m } from "../paraglide/messages.js";
  import { ROW_ICONS } from "./icons.ts";
  import type { Row } from "./listing.ts";
  import { rowWords } from "./row-words.ts";

  let { rows, onselect }: { rows: readonly Row[]; onselect: (id: Id) => void } = $props();
</script>

{#if rows.length === 0}
  <p class="px-1 text-sm text-muted-foreground">{m.editor_level_empty()}</p>
{:else}
  <section
    aria-label={m.editor_level_list()}
    class="overflow-hidden rounded-lg ring-1 ring-border/60"
  >
    <Item.Group class="gap-0 divide-y divide-border/60">
      {#each rows as row (row.id)}
        {#if row.pickable}
          <div class={[row.depth === 1 && "pl-6"]}>
            <DrillRow
              group={{ id: String(row.id), label: rowWords(row), icon: ROW_ICONS[row.name] }}
              onclick={() => {
                onselect(row.id);
              }}
            />
          </div>
        {:else}
          <h3 class="px-4 pt-3 pb-1.5 text-xs font-medium text-muted-foreground">
            {rowWords(row)}
          </h3>
        {/if}
      {/each}
    </Item.Group>
  </section>
{/if}
