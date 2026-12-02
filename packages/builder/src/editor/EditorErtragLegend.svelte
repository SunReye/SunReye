<!--
  The modules' loss tint's legend (ADR 37, #1000): the ramp from the least loss, bright, to the
  most, dark, and grey for a module that makes nothing, where one does.
-->
<script lang="ts">
  import type { ModuleYear } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import { lossShares, spanOf } from "./module-loss.ts";
  import { shareText } from "./numbers.ts";
  import { RAMP_CSS } from "./ramp.ts";

  let { modules }: { modules: readonly ModuleYear[] } = $props();

  const shares = $derived(lossShares(modules));
  const span = $derived(spanOf(shares));
  const nothing = $derived([...shares.values()].includes(null));
</script>

<section class="flex flex-col gap-1.5" aria-label={m.editor_ertrag_legend()}>
  <h3 class="text-sm font-medium">{m.editor_ertrag_legend()}</h3>
  <div class="h-2 rounded-full" style:background="linear-gradient(to left, {RAMP_CSS})"></div>
  <div class="flex justify-between text-xs text-muted-foreground tabular-nums">
    <span>{shareText(span.least)}</span>
    <span>{shareText(span.most)}</span>
  </div>
  {#if nothing}
    <div class="flex items-center gap-2 text-xs text-muted-foreground">
      <span class="size-3 shrink-0 rounded-full bg-[#6b7280]"></span>
      {m.editor_ertrag_legend_nothing()}
    </div>
  {/if}
</section>
