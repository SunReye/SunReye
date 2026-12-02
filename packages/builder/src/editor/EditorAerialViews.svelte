<!--
  The aerial image's controls among a canvas's views (ADR 33): while it shows, the model's opacity
  over it, a slider in a chip from the least the model is drawn at to whole, and always the toggle.
-->
<script lang="ts">
  import ImageIcon from "@lucide/svelte/icons/image";
  import { Button } from "@sunreye/ui/button";
  import { Slider } from "@sunreye/ui/slider";
  import { m } from "../paraglide/messages.js";
  import { LEAST, type Underlay } from "./underlay.svelte.ts";

  let { aerial }: { aerial: Underlay } = $props();

  const percent = $derived(Math.round(aerial.opacity * 100));
</script>

{#if aerial.shown}
  <div
    class="canvas-chip flex h-11 w-28 items-center rounded-md px-3 ring-1 ring-border/60 elevation-1"
  >
    <Slider
      type="single"
      min={LEAST * 100}
      max={100}
      step={5}
      value={percent}
      aria-label={m.editor_aerial_opacity()}
      aria-valuetext={`${percent} %`}
      onValueChange={(next: number) => {
        aerial.onopacity(next / 100);
      }}
    />
  </div>
{/if}
<Button
  variant="ghost"
  aria-label={m.editor_aerial()}
  aria-pressed={aerial.shown}
  class={["canvas-chip size-11 ring-1 ring-border/60 elevation-1", aerial.shown && "bg-accent"]}
  onclick={aerial.ontoggle}
>
  <ImageIcon />
</Button>
