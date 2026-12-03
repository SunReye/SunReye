<!--
  An equipment object's page (ADR 34, #980): its kind is the section's name, its device is named
  by the host's plant, or said to be gone, then, read only, the wall it hangs on and its place
  along it (#1026). Another device is not offered: it is deleted, by the ⋯,
  and added again.
-->
<script lang="ts">
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import type { PlantDevice } from "./equipment-adding.ts";
  import EditorFact from "./EditorFact.svelte";
  import type { Stand } from "./facts.ts";
  import { shownNumber } from "./numbers.ts";
  import { wallWords } from "./row-words.ts";

  let {
    device,
    plant,
    stand,
  }: {
    /** The plant's device it stands for. */
    device: number;
    plant: readonly PlantDevice[];
    /** Its wall and its place along it; none where its wall is gone. */
    stand?: Stand | undefined;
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
    </Item.Root>
  </Item.Group>
</section>
{#if stand !== undefined}
  <section class="flex flex-col gap-1.5" aria-label={m.editor_device_wall()}>
    <Item.Group class="gap-0 rounded-lg ring-1 ring-border/60">
      <EditorFact label={m.editor_device_wall()} value={wallWords(stand.wall)} />
      <EditorFact label={m.editor_device_along()} value={`${shownNumber(stand.offset, 2)} m`} />
    </Item.Group>
  </section>
{/if}
