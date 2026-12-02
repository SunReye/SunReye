<!--
  What a context menu says before its rows (ADR 31 *The menu*, #1016): the object's list name over
  its facts, and with modules to wire, how many.
-->
<script lang="ts">
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import { m } from "../paraglide/messages.js";
  import type { Heading } from "./menu-shape.ts";

  let {
    title,
    toWire,
    microInverters,
  }: {
    title?: Heading | undefined;
    toWire: number;
    microInverters: boolean;
  } = $props();
</script>

{#if title !== undefined}
  <div class="grid gap-px px-2 pt-1.5 pb-1.5">
    <span class="text-[12.5px] font-semibold">{title.name}</span>
    {#if title.facts !== undefined}
      <span class="text-[11px] text-muted-foreground">{title.facts}</span>
    {/if}
  </div>
  <ContextMenu.Separator />
{/if}
{#if toWire > 0}
  <p class="px-2 py-1.5 text-xs text-muted-foreground">
    {microInverters
      ? m.editor_wire_selected_micro_inverters({ count: toWire })
      : m.editor_wire_selected({ count: toWire })}
  </p>
{/if}
