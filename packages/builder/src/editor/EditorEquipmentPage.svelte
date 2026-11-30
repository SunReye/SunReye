<!--
  An equipment object's page (ADR 34, #980): its kind is the section's name, its device is named
  by the host's plant, or said to be gone, and it can be removed. Another device is not offered:
  it is deleted and added again.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import type { PlantDevice } from "./equipment-adding.ts";

  let {
    device,
    plant,
    onact,
  }: {
    /** The plant's device it stands for. */
    device: number;
    plant: readonly PlantDevice[];
    onact: (action: Action) => void;
  } = $props();

  const name = $derived(plant.find(({ id }) => id === device)?.name);
</script>

<section class="flex flex-col gap-1.5" aria-label={m.editor_equipment_device()}>
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_equipment_device()}</h3>
  <Item.Group class="gap-0 rounded-lg ring-1 ring-border/60">
    <Item.Root size="sm" class="min-h-11 rounded-none border-0 px-4 py-1.5">
      <Item.Content>
        <Item.Title class={[name === undefined && "text-warning"]}>
          {name ?? m.editor_equipment_device_gone()}
        </Item.Title>
      </Item.Content>
      <Item.Actions>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => {
            onact("delete");
          }}
        >
          {m.editor_equipment_remove()}
        </Button>
      </Item.Actions>
    </Item.Root>
  </Item.Group>
</section>
