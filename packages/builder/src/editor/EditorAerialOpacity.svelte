<!--
  The model's opacity over the aerial image (ADR 33): a slider from the least the model is drawn at
  to whole, in 5 % steps, with its value beside it. The view bar holds it compact, its tooltip
  naming it; the phone's view drawer, which has the room and no hover, writes "Deckkraft" in its
  row.
-->
<script lang="ts">
  import { Slider } from "@sunreye/ui/slider";
  import * as Tooltip from "@sunreye/ui/tooltip";
  import { m } from "../paraglide/messages.js";
  import { LEAST, type Underlay } from "./underlay.svelte.ts";

  let { aerial, labelled = false }: { aerial: Underlay; labelled?: boolean } = $props();

  const percent = $derived(Math.round(aerial.opacity * 100));
</script>

{#snippet slider(width: string)}
  <Slider
    type="single"
    class={width}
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
  <span class="w-10 shrink-0 text-right text-sm tabular-nums">{percent} %</span>
{/snippet}

{#if labelled}
  <div class="flex min-h-11 items-center gap-3 px-1">
    <span class="text-sm">{m.editor_aerial_opacity()}</span>
    {@render slider("min-w-24 flex-1")}
  </div>
{:else}
  <Tooltip.Provider>
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <div {...props} class="flex h-9 items-center gap-1 px-2">
            {@render slider("w-20")}
          </div>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content side="top" sideOffset={8} variant="canvas-chip">
        {m.editor_aerial_opacity()}
      </Tooltip.Content>
    </Tooltip.Root>
  </Tooltip.Provider>
{/if}
