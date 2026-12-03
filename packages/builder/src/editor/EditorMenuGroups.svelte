<!--
  A context menu's rows in groups divided by separators (ADR 31 *The menu*, #1016, #1017): a row
  of its own, or a submenu.
-->
<script lang="ts">
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import type { Action } from "./editor.ts";
  import EditorMenuRow from "./EditorMenuRow.svelte";
  import EditorMenuSub from "./EditorMenuSub.svelte";
  import type { Mode } from "./filter.ts";
  import type { Entry, SubId } from "./menu-tree.ts";
  import { labelOf } from "./menu-words.ts";

  let {
    groups,
    mode,
    boundary,
    touch,
    wall,
    microInverters,
    ondrill,
    onact,
  }: {
    groups: readonly (readonly Entry[])[];
    mode?: Mode | undefined;
    boundary: HTMLElement | null;
    touch: boolean;
    wall: boolean;
    microInverters: boolean;
    ondrill: (sub: SubId) => void;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();
</script>

{#each groups as group, at (at)}
  {#if at > 0}
    <ContextMenu.Separator />
  {/if}
  {#each group as entry (entry.kind === "item" ? entry.item.action : entry.id)}
    {#if entry.kind === "sub"}
      <EditorMenuSub
        sub={entry}
        {boundary}
        {touch}
        {wall}
        {microInverters}
        ondrill={() => {
          ondrill(entry.id);
        }}
        {onact}
      />
    {:else}
      <EditorMenuRow
        item={entry.item}
        current={entry.item.action === mode}
        label={labelOf(entry.item, microInverters, wall)}
        {onact}
      />
    {/if}
  {/each}
{/each}
