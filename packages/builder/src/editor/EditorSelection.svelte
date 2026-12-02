<!--
  The selection in the inspector: its exact numbers and what it carries, and for one module, field
  or roof face where the filter picks modules, its modules (#958), a module's string (#960) and
  a module's or a device's optimizer or micro-inverter (#969, #971), and for an equipment object
  its device and its removal, on a wall or the ground (#980, #981); the grid object's page has
  neither (#983).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorModules from "./EditorModules.svelte";
  import EditorDevice from "./EditorDevice.svelte";
  import EditorEquipmentPage from "./EditorEquipmentPage.svelte";
  import EditorErtragModule from "./EditorErtragModule.svelte";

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

  // The grid object names no device: its page has neither one nor removal (#983).
  const device = $derived(equipment?.device);
</script>

{#if view.level === "ertrag"}
  <!-- It edits nothing: a module's numbers alone; a face's are the map's (#1001). -->
  {#if one?.kind === "module"}
    <EditorErtragModule id={one.id} year={view.results?.year} />
  {/if}
{:else}
  <EditorFields
    inspected={view.inspected}
    measured={view.measured}
    refused={view.refused}
    {onenter}
  />
  {#if equipment !== undefined}
    {#if device !== undefined}
      <EditorEquipmentPage {device} plant={view.plant} {onact} />
    {/if}
  {:else if one?.kind === "optimizer" || one?.kind === "microInverter"}
    <EditorDevice {one} devices={view.devices.one} {onenter} {onact} />
  {:else if one !== undefined}
    <EditorModules
      {one}
      types={view.types}
      fill={view.fill}
      laying={view.laying}
      restring={view.restring}
      lies={view.lies}
      devices={view.devices.one}
      {onenter}
      {onact}
    />
  {/if}
{/if}
