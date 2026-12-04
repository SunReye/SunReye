<!--
  A phone's view controls at the canvas's top right (ADR 35 *Three conditions*, #1029, #1040): one
  canvas chip of the compass and one view button, whose drawer holds the cameras, the sun, the
  weather and Ertrag's time slider. In the roof view Back takes the button's place, as it takes the
  views' in the view bar.
-->
<script lang="ts">
  import Layers from "@lucide/svelte/icons/layers";
  import { Button } from "@sunreye/ui/button";
  import ResponsiveSheet from "../components/responsive-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import EditorBack from "./EditorBack.svelte";
  import EditorChipBar from "./EditorChipBar.svelte";
  import EditorCompass from "./EditorCompass.svelte";
  import EditorViewSheet from "./EditorViewSheet.svelte";
  import type { ComponentProps } from "svelte";

  type Sheet = ComponentProps<typeof EditorViewSheet>;

  let { seen, onlook, ...sheet }: Sheet = $props();

  let open = $state(false);
</script>

{#snippet compass()}
  <EditorCompass {seen} {onlook} />
{/snippet}

{#snippet views()}
  {#if seen.kind === "roof"}
    <EditorBack
      onback={() => {
        onlook("back");
      }}
    />
  {:else}
    <Button
      variant="ghost"
      size="icon"
      aria-label={m.editor_view_bar()}
      aria-expanded={open}
      onclick={() => {
        open = true;
      }}
    >
      <Layers />
    </Button>
  {/if}
{/snippet}

<div class="absolute top-3 right-3 z-10">
  <EditorChipBar groups={[compass, views]} />
</div>
<ResponsiveSheet bind:open label={m.editor_view_bar()} titled picker>
  <EditorViewSheet {seen} {onlook} {...sheet} />
</ResponsiveSheet>
