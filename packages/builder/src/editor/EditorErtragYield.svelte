<!--
  The year's yield, the Ertrag page's first figure (ADR 35 *Ertrag's pages*, #1028): what the
  plant delivers, where its chain ends.
-->
<script lang="ts">
  import type { YearResults } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import { chainOf } from "./loss-chain.ts";
  import { energyText } from "./numbers.ts";

  let { chain }: { chain: YearResults["chain"] } = $props();
</script>

<div class="flex items-baseline justify-between gap-2">
  <span class="text-sm text-muted-foreground">{m.editor_ertrag_energy()}</span>
  <span class="text-lg font-semibold tabular-nums">{energyText(chainOf(chain).end.energy)}</span>
</div>
