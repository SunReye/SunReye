<!--
  What is added as an equipment object (ADR 34, #977): each of the plant's devices of a kind that
  has no object yet, by its device's name, hung in the first free place on a wall. The new one is
  picked.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import type { EquipmentOffer } from "./equipment-adding.ts";

  let { offered, onact }: { offered: readonly EquipmentOffer[]; onact: (action: Action) => void } =
    $props();
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_add_equipment()}>
  <h3 class="text-sm font-medium">{m.editor_add_equipment()}</h3>
  {#each offered as offer (offer.action)}
    <Button
      variant="ghost"
      size="sm"
      class="justify-start"
      onclick={() => {
        onact(offer.action);
      }}
    >
      {offer.name}
    </Button>
  {:else}
    <p class="text-sm text-muted-foreground">{m.editor_add_equipment_none()}</p>
  {/each}
</section>
