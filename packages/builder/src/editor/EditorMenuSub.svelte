<!--
  A submenu of the context menu (ADR 31 *The menu*, #1017), one level deep. With a mouse it flies
  out beside its row, kept inside the canvas and scrolling in itself; on touch its row opens it in
  the menu's place, under "Zurück" (`drilled`).
-->
<script lang="ts">
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import type { Action } from "./editor.ts";
  import EditorMenuRow from "./EditorMenuRow.svelte";
  import { labelOf } from "./menu-words.ts";
  import { SUB_ICONS, SUB_WORDS } from "./menu-sub-words.ts";
  import type { Entry } from "./menu-tree.ts";

  let {
    sub,
    boundary,
    touch,
    wall,
    microInverters,
    ondrill,
    onact,
  }: {
    sub: Extract<Entry, { kind: "sub" }>;
    /** The canvas the submenu stays inside. */
    boundary: HTMLElement | null;
    /** The menu drills in place: no flyout. */
    touch: boolean;
    wall: boolean;
    microInverters: boolean;
    ondrill: () => void;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();

  const Icon = $derived(SUB_ICONS[sub.id]);
  const ROW = "min-h-7 gap-2 px-2 py-0.5 text-[12.5px] touch:min-h-10.5";
</script>

{#snippet face()}
  <span class="flex size-4 shrink-0 items-center justify-center">
    <Icon class="size-[15px] opacity-75" />
  </span>
  <span class="flex-1">{SUB_WORDS[sub.id]()}</span>
{/snippet}

{#if touch}
  <ContextMenu.Item
    class={ROW}
    onSelect={(event) => {
      event.preventDefault();
      ondrill();
    }}
  >
    {@render face()}
    <ChevronRight class="size-3.5 text-muted-foreground" />
  </ContextMenu.Item>
{:else}
  <ContextMenu.Sub>
    <ContextMenu.SubTrigger class={ROW}>
      {@render face()}
    </ContextMenu.SubTrigger>
    <ContextMenu.SubContent
      variant="canvas-chip"
      collisionBoundary={boundary}
      collisionPadding={4}
      class={sub.columns === 2 ? "w-[330px]" : "w-[200px]"}
      onInteractOutside={(event) => {
        event.preventDefault();
      }}
      onEscapeKeydown={(event) => {
        event.preventDefault();
      }}
      oncontextmenu={(event) => {
        // Portalled apart from the menu, so the menu's own guard never sees a right click here.
        event.preventDefault();
      }}
    >
      <div class={["p-1", sub.columns === 2 && "grid grid-cols-2 gap-x-0.5"]}>
        {#each sub.items as item (item.action)}
          <EditorMenuRow {item} plain label={labelOf(item, microInverters, wall)} {onact} />
        {/each}
      </div>
    </ContextMenu.SubContent>
  </ContextMenu.Sub>
{/if}
