<!--
  One group of the selection's numbers under its title (ADR 35 *The inspector*, #1025): size,
  place, or the roof; the place ends with the turn to make.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import * as Item from "@sunreye/ui/item";
  import type { Entry } from "./editor.ts";
  import EditorNumberRow from "./EditorNumberRow.svelte";
  import EditorTurn from "./EditorTurn.svelte";
  import type { Field, Group } from "./fields.ts";

  let {
    id,
    group,
    inForce,
    onenter,
  }: {
    id: Id;
    group: Group;
    inForce: (id: Id, field: Field) => string | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  const { title, rows, turn } = $derived(group);
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
  <Item.Group class="gap-0 divide-y divide-border/60 rounded-lg ring-1 ring-border/60">
    {#each rows as shown (shown.label)}
      <EditorNumberRow {id} {shown} {inForce} {onenter} />
    {/each}
    {#if turn === true}
      <EditorTurn {id} {onenter} />
    {/if}
  </Item.Group>
</div>
