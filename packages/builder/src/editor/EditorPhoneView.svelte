<!--
  A phone's view controls at the canvas's top right (ADR 35 *Three conditions*, #1029): the compass
  and one view button, whose drawer holds the cameras, the sun, the weather and Ertrag's time
  slider. In the roof view Back takes the button's place, as it takes the views' in the view bar.
-->
<script lang="ts">
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import Layers from "@lucide/svelte/icons/layers";
  import { Button } from "@sunreye/ui/button";
  import DrawerSheet from "../components/drawer-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import EditorCompass from "./EditorCompass.svelte";
  import EditorViewSheet from "./EditorViewSheet.svelte";
  import type { ComponentProps } from "svelte";

  type Sheet = ComponentProps<typeof EditorViewSheet>;

  let { seen, onlook, ...sheet }: Sheet = $props();

  let open = $state(false);
</script>

<div class="absolute top-3 right-3 z-10 flex items-center gap-1.5">
  <EditorCompass {seen} {onlook} />
  {#if seen.kind === "roof"}
    <Button
      variant="ghost"
      class="canvas-chip h-11 ring-1 ring-border/60 elevation-1"
      onclick={() => {
        onlook("back");
      }}
    >
      <ArrowLeft />
      {m.editor_view_back()}
    </Button>
  {:else}
    <Button
      variant="ghost"
      aria-label={m.editor_view_bar()}
      aria-expanded={open}
      class="canvas-chip size-11 ring-1 ring-border/60 elevation-1"
      onclick={() => {
        open = true;
      }}
    >
      <Layers />
    </Button>
  {/if}
</div>
<DrawerSheet bind:open label={m.editor_view_bar()} titled>
  <EditorViewSheet {seen} {onlook} {...sheet} />
</DrawerSheet>
