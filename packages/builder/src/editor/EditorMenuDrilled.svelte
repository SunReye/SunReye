<!--
  A submenu drilled into on touch (ADR 31 *The menu*, #1017): in the menu's place, under "Zurück".
-->
<script lang="ts">
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import EditorMenuRow from "./EditorMenuRow.svelte";
  import type { Item } from "./menu.ts";
  import { labelOf } from "./menu-words.ts";

  let {
    items,
    wall,
    microInverters,
    onback,
    onact,
  }: {
    items: readonly Item[];
    wall: boolean;
    microInverters: boolean;
    onback: () => void;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();
</script>

<ContextMenu.Item
  class="min-h-7 gap-2 px-2 py-0.5 text-[12.5px] touch:min-h-10.5"
  onSelect={(event) => {
    event.preventDefault();
    onback();
  }}
>
  <span class="flex size-4 shrink-0 items-center justify-center">
    <ArrowLeft class="size-[15px] opacity-75" />
  </span>
  <span class="flex-1">{m.editor_view_back()}</span>
</ContextMenu.Item>
<ContextMenu.Separator />
{#each items as item (item.action)}
  <EditorMenuRow {item} plain label={labelOf(item, microInverters, wall)} {onact} />
{/each}
