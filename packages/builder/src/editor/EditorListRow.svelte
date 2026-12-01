<!--
  A row of EditorList a filter picks: its name beside what is amiss with it, a click selecting its
  object, and a button removing it where its device is gone.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import DrillRow from "../components/drill-in/drill-row.svelte";
  import { m } from "../paraglide/messages.js";
  import { ROW_ICONS } from "./icons.ts";
  import type { Row } from "./listing.ts";
  import { rowWords } from "./row-words.ts";

  let {
    row,
    onselect,
    onremove,
  }: {
    row: Row;
    onselect: (id: Id) => void;
    onremove: (id: Id) => void;
  } = $props();

  /** What a row says beside its name: its device is gone, or it needs a new place. */
  const summaryOf = ({ deviceGone, needsNewPlace }: Row): string | undefined => {
    if (deviceGone === true) return m.editor_equipment_device_gone();

    return needsNewPlace === true ? m.editor_needs_new_place() : undefined;
  };

  const summary = $derived(summaryOf(row));
</script>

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
