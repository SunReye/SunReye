<!--
  A loss chain (ADR 17, ADR 37, #1000): the light on the planes, each loss the run computed by its
  name, its energy and its share of that light, a gain marked with a plus, then what reaches AC,
  or DC where no inverter step follows. Each row's bar is what is left of the light after it.
-->
<script lang="ts">
  import type { Chain } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import { chainOf } from "./loss-chain.ts";
  import { energyText, shareText } from "./numbers.ts";

  let { chain }: { chain: Chain } = $props();

  const shown = $derived(chainOf(chain));
  const of = (energy: number) => (shown.planes > 0 ? energy / shown.planes : 0);
</script>

<ol class="flex flex-col gap-2">
  <li class="flex flex-col gap-1">
    <div class="flex items-baseline justify-between gap-2 text-sm font-medium">
      <span>{m.editor_ertrag_planes()}</span>
      <span class="tabular-nums">{energyText(shown.planes)}</span>
    </div>
    <div class="h-1.5 rounded-full bg-[var(--e-solar)]"></div>
  </li>
  {#each shown.rows as row (row.id)}
    <li class="flex flex-col gap-1">
      <div class="flex items-baseline justify-between gap-2 text-sm">
        <span class="min-w-0 truncate">{row.name}</span>
        <span
          class={["shrink-0 tabular-nums", row.gain ? "text-foreground" : "text-muted-foreground"]}
        >
          {row.gain ? "+" : "−"}{energyText(Math.abs(row.lost))}
          <span class="text-xs">({shareText(Math.abs(of(row.lost)))})</span>
        </span>
      </div>
      <div class="h-1.5 rounded-full bg-muted">
        <div
          class="h-full rounded-full bg-[var(--e-solar)] opacity-70"
          style:width="{Math.min(Math.max(of(row.after), 0), 1) * 100}%"
        ></div>
      </div>
    </li>
  {/each}
  <li class="flex items-baseline justify-between gap-2 border-t pt-2 text-sm font-medium">
    <span>{shown.end.side === "ac" ? m.editor_ertrag_ac() : m.editor_ertrag_dc()}</span>
    <span class="tabular-nums">{energyText(shown.end.energy)}</span>
  </li>
</ol>
