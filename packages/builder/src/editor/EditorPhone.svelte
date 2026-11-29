<!--
  A phone's own buttons on the canvas (ADR 35 *Layout*, #929): undo, and "+", which opens a sheet
  of everything that can be added. Choosing one closes the sheet; it is placed as the add list in
  the inspector places it.
-->
<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { Button } from "@sunreye/ui/button";
  import ResponsiveSheet from "../components/responsive-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorAdds from "./EditorAdds.svelte";
  import EditorRoofAdds from "./EditorRoofAdds.svelte";
  import EditorGround from "./EditorGround.svelte";
  import EditorReady from "./EditorReady.svelte";

  let { view, onact }: { view: View; onact: (action: Action) => void } = $props();

  let adding = $state(false);

  /** The filter draws, so ready roofs and a rectangle can be added where nothing is selected. */
  const drawing = $derived(view.modes.includes("rectangle"));

  /** Nothing can be added at this level and selection. */
  const empty = $derived(
    !view.dormers && !view.openings && !view.roofItems && !view.obstacles && !drawing,
  );

  /** An addition chosen: the sheet closes, and the item is placed. */
  function add(action: Action) {
    adding = false;
    onact(action);
  }
</script>

<div
  class="canvas-chip ml-auto flex flex-col gap-0.5 rounded-md p-0.5 ring-1 ring-border/60 elevation-1"
>
  <Button
    variant="ghost"
    size="icon-lg"
    aria-label={m.builder_undo()}
    onclick={() => {
      onact("undo");
    }}
  >
    <Undo2 />
  </Button>
  <Button
    size="icon-lg"
    aria-label={m.builder_add()}
    onclick={() => {
      adding = true;
    }}
  >
    <Plus />
  </Button>
</div>

<ResponsiveSheet bind:open={adding} label={m.builder_add()} class="canvas-chip">
  <div
    class="flex min-h-0 touch-pan-y flex-col gap-3 overflow-y-auto px-4 pt-1 pb-2"
    data-vaul-no-drag
  >
    <h2 class="px-1 text-lg font-semibold">{m.builder_add()}</h2>
    {#if view.dormers}
      <EditorReady kind="dormer" onact={add} />
    {/if}
    {#if view.openings}
      <EditorAdds onact={add} />
    {/if}
    {#if view.roofItems}
      <EditorRoofAdds onact={add} />
    {/if}
    {#if view.obstacles}
      <EditorGround onact={add} />
    {/if}
    {#if drawing}
      <EditorReady kind="roof" onact={add} />
      <section class="flex flex-col gap-1" aria-label={m.editor_add_draw()}>
        <h3 class="text-sm font-medium">{m.editor_add_draw()}</h3>
        <Button
          variant="ghost"
          size="sm"
          class="justify-start"
          onclick={() => {
            add("rectangle");
          }}
        >
          {m.editor_mode_rectangle()}
        </Button>
      </section>
    {/if}
    {#if empty}
      <p class="text-sm text-muted-foreground">{m.editor_level_empty()}</p>
    {/if}
  </div>
</ResponsiveSheet>
