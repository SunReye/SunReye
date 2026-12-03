<!--
  The selection in the inspector, in the one order (ADR 35 *The inspector*, #1026): its numbers,
  then its look or wiring, then what stands on it. For one module, field or roof face where the
  filter picks modules that is its modules (#958), a module's string and place in it (#960) and a
  module's or a device's optimizer or micro-inverter (#969, #971); for an equipment object its
  device, wall and place, read only (#980, #981); the grid object's page has no device (#983). No
  page carries a verb of its own: the ⋯ does.
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorSeveral from "./EditorSeveral.svelte";
  import EditorModules from "./EditorModules.svelte";
  import EditorDevice from "./EditorDevice.svelte";
  import EditorEquipmentPage from "./EditorEquipmentPage.svelte";
  import EditorStands from "./EditorStands.svelte";
  import EditorWarned, { underValues } from "./EditorWarned.svelte";
  import type { Id } from "@sunreye/scene";
  import type { Count } from "./row-groups.ts";

  let {
    view,
    onact,
    onenter,
    onselect,
    ondrill,
    onhover,
  }: {
    view: View;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    onselect: (id: Id) => void;
    ondrill: (count: Count) => void;
    onhover: (id: Id | undefined) => void;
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

<EditorWarned warnings={view.warnings} ids={view.selection} besides={underValues(one?.kind)} />
{#if view.inspected.length > 1}
  <EditorSeveral
    inspected={view.inspected}
    listed={view.listed}
    types={view.types}
    {onenter}
    {onselect}
    {onhover}
  />
{:else}
  <EditorFields
    inspected={view.inspected}
    listed={view.listed}
    measured={view.measured}
    refused={view.refused}
    asked={view.roofAsked}
    {onenter}
  />
  {#if equipment !== undefined}
    {#if device !== undefined}
      <EditorEquipmentPage {device} plant={view.plant} stand={view.stand} />
    {/if}
  {:else if one?.kind === "optimizer" || one?.kind === "microInverter"}
    <EditorDevice {one} devices={view.devices.one} {onenter} />
  {:else if one !== undefined}
    <EditorModules
      {one}
      types={view.types}
      fill={view.fill}
      laying={view.laying}
      restring={view.restring}
      warnings={view.warnings}
      lies={view.lies}
      devices={view.devices.one}
      {onenter}
      {onact}
    />
  {/if}
  <EditorStands {view} {onact} {ondrill} {onhover} />
{/if}
