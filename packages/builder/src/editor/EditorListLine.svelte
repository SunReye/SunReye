<!--
  One pickable row of a list (ADR 31 *Lists*, #1025): its name, one fact and what is amiss with it
  under it; a button deletes it where its device is gone, read "Löschen" as every removal (#1017).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { View } from "./editor.ts";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import EditorListRow from "./EditorListRow.svelte";
  import EditorWarned from "./EditorWarned.svelte";
  import { ROW_ICONS } from "./icons.ts";
  import type { Row } from "./listing.ts";
  import { factWords, rowWords } from "./row-words.ts";

  let {
    row,
    warnings,
    marked,
    onselect,
    onremove,
    onhover,
  }: {
    row: Row;
    warnings: View["warnings"];
    marked: boolean;
    onselect: (id: Id) => void;
    onremove: (id: Id) => void;
    onhover: (id: Id | undefined) => void;
  } = $props();

  /** What is amiss with it: its device is gone, or it needs a new place. */
  const amiss = $derived.by(() => {
    if (row.deviceGone === true) return m.editor_equipment_device_gone();

    return row.needsNewPlace === true ? m.editor_needs_new_place() : undefined;
  });
</script>

<div class="flex items-center">
  <div class="min-w-0 flex-1">
    <EditorListRow
      label={rowWords(row)}
      fact={row.fact && factWords(row.fact)}
      icon={row.depth === 0 ? ROW_ICONS[row.name] : undefined}
      nested={row.depth === 1}
      {marked}
      onclick={() => {
        onselect(row.id);
      }}
      onhover={(over) => {
        onhover(over ? row.id : undefined);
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
      {m.editor_menu_delete()}
    </Button>
  {/if}
</div>
{#if amiss !== undefined}
  <p class="px-3 pb-1 text-xs text-warning">{amiss}</p>
{/if}
<EditorWarned {warnings} ids={[row.id]} nested={row.depth === 1} />
