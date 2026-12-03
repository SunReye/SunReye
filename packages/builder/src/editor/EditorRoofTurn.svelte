<!--
  "First drehen" (ADR 35 *The roof chooser*, #1035): turns a building's ridge a quarter, one
  reshape; a roof without a ridge cannot be turned. On the building's page and in the new
  building's chip, where it is one of the bar's 36 px controls (ADR 21).
-->
<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import type { Id, ReadyRoof } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./entries.ts";
  import { turns } from "./roof-choices.ts";

  let {
    building,
    roof,
    inChip = false,
    onenter,
  }: {
    building: Id;
    roof: ReadyRoof;
    /** In a canvas chip: no surface of its own, at the bar's height. */
    inChip?: boolean;
    onenter: (entry: Entry) => void;
  } = $props();
</script>

<Button
  variant={inChip ? "ghost" : "outline"}
  size={inChip ? "default" : "sm"}
  class={inChip ? undefined : "self-start"}
  disabled={!turns(roof)}
  onclick={() => {
    onenter({ roofChange: { building, turnRidge: true } });
  }}
>
  <RotateCw />
  {m.editor_roof_turn()}
</Button>
