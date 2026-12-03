<!--
  One bar over the canvas (ADR 21 *Canvas chips*, ADR 35 *The view bar*, #1040): a single canvas
  chip 44 px high whose controls are the kit's 36 px ones with the same corners and no surface of
  their own, its groups divided by rules. The view bar, Ertrag's docked time, Wire's bars, the next
  step and a phone's compass and view button are each one.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { Separator } from "@sunreye/ui/separator";

  let {
    label,
    role = "group",
    scrolls = false,
    groups,
  }: {
    /** None where the bar is not a group of its own name. */
    label?: string | undefined;
    role?: "group" | "toolbar";
    /** What does not fit scrolls sideways, on one row that never wraps. */
    scrolls?: boolean;
    /** Each group of controls, a rule between two. */
    groups: readonly Snippet[];
  } = $props();
</script>

<div
  {role}
  aria-label={label}
  class={[
    "canvas-chip flex h-11 max-w-full shrink-0 items-center gap-0.5 rounded-lg p-1 text-sm whitespace-nowrap ring-1 ring-border/60 elevation-1",
    scrolls && "no-scrollbar overflow-x-auto",
  ]}
>
  {#each groups as group, at (group)}
    {#if at > 0}
      <Separator orientation="vertical" class="mx-1 data-vertical:h-5 data-vertical:self-center" />
    {/if}
    {@render group()}
  {/each}
</div>
