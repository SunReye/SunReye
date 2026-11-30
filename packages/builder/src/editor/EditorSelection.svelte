<!--
  The selection in the inspector: its exact numbers and what it carries, and for one module, field
  or roof face where the filter picks modules, its modules (#958), a module's string (#960) and
  a module's or a device's optimizer or micro-inverter (#969, #971), and for an equipment object
  its device and its removal, on a wall or the ground (#980, #981).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorModules from "./EditorModules.svelte";
  import EditorDevice from "./EditorDevice.svelte";
  import EditorEquipmentPage from "./EditorEquipmentPage.svelte";

  let {
    view,
    onact,
    onenter,
  }: {
    view: View;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
  } = $props();

  const one = $derived(view.inspected.length === 1 ? view.inspected[0] : undefined);

  const equipment = $derived(
    one?.values?.kind === "equipment" || one?.values?.kind === "groundEquipment"
      ? one.values
      : undefined,
  );
</script>

<EditorFields
  inspected={view.inspected}
  measured={view.measured}
  refused={view.refused}
  {onenter}
/>
{#if equipment !== undefined}
  <EditorEquipmentPage device={equipment.device} plant={view.plant} {onact} />
{:else if one?.kind === "optimizer" || one?.kind === "microInverter"}
  <EditorDevice {one} devices={view.devices.one} {onenter} {onact} />
{:else if one !== undefined}
  <EditorModules
    {one}
    types={view.types}
    fill={view.fill}
    laying={view.laying}
    restring={view.restring}
    devices={view.devices.one}
    {onenter}
    {onact}
  />
{/if}
