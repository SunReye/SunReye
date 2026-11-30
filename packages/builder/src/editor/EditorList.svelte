<!--
  A level's objects (ADR 31 *Lists*, #941): each building with what the level lists of it under
  it, on one surface. A row its filter picks selects its object as a click in the canvas would; a
  building the filter does not pick only heads its rows.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import * as Item from "@sunreye/ui/item";
  import DrillRow from "../components/drill-in/drill-row.svelte";
  import { m } from "../paraglide/messages.js";
  import { ROW_ICONS } from "./icons.ts";
  import type { Row } from "./listing.ts";
  import { rowWords } from "./row-words.ts";

  let {
    rows,
    onselect,
    onremove,
  }: {
    rows: readonly Row[];
    onselect: (id: Id) => void;
    /** An object whose device is gone is removed from its row. */
    onremove: (id: Id) => void;
  } = $props();

  /** What a row says beside its name: its device is gone, or it needs a new place. */
  const summaryOf = ({ deviceGone, needsNewPlace }: Row): string | undefined => {
    if (deviceGone === true) return m.editor_equipment_device_gone();

    return needsNewPlace === true ? m.editor_needs_new_place() : undefined;
  };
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
          {@const summary = summaryOf(row)}
          <div class={["flex items-center", row.depth === 1 && "pl-6"]}>
            <div class="min-w-0 flex-1">
              <DrillRow
                group={{
                  id: String(row.id),
                  label: rowWords(row),
                  icon: ROW_ICONS[row.name],
                  ...(summary !== undefined && { summary }),
                }}
                onclick={() => {
                  onselect(row.id);
                }}
              />
            </div>
            {#if row.deviceGone === true}
              <Button
                variant="ghost"
                size="sm"
                class="mr-2"
                onclick={() => {
                  onremove(row.id);
                }}
              >
                {m.editor_equipment_remove()}
              </Button>
            {/if}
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
