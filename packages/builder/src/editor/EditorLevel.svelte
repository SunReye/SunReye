<!--
  A level's page (ADR 31 *Lists*, #941): its objects, on the Modules level its module, optimizer and
  micro-inverter types apart from them (#957, #969, #971), and on the Strings level its inverters,
  inputs and strings (#959, #960), and on the Equipment level the plant's devices without an
  object (#977).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorRows from "./EditorRows.svelte";
  import EditorStrings from "./EditorStrings.svelte";
  import EditorDeviceTypes from "./EditorDeviceTypes.svelte";
  import EditorEquipment from "./EditorEquipment.svelte";
  import EditorErtrag from "./EditorErtrag.svelte";
  import EditorTypes from "./EditorTypes.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Count } from "./row-groups.ts";
  import { MICRO_INVERTER_FORM, OPTIMIZER_FORM } from "./type-forms.ts";

  let {
    view,
    marked,
    onact,
    onenter,
    onselect,
    onhover,
    ondrill,
  }: {
    view: View;
    /** The objects whose rows are marked: the selection's, or what Back came from. */
    marked: View["selection"];
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    onselect: (id: View["selection"][number]) => void;
    onhover: (id?: View["selection"][number]) => void;
    ondrill: (count: Count) => void;
  } = $props();

  const types = $derived(view.listed.filter(({ kind }) => kind === "moduleType"));
</script>

{#if view.level === "ertrag"}
  <EditorErtrag
    results={view.results}
    plant={view.plant}
    wiring={view.wiring}
    learned={view.learned}
  />
{:else}
  <EditorRows {view} {marked} {onact} {onselect} {onhover} {ondrill} />
{/if}
{#if view.level === "modules"}
  <EditorTypes {types} library={view.library} {onenter} />
  <EditorDeviceTypes
    title={m.editor_optimizer_types()}
    none={m.editor_optimizer_types_none()}
    types={view.devices.optimizer.types}
    library={view.devices.optimizer.library}
    form={OPTIMIZER_FORM}
    entry={(optimizerType) => ({ optimizerType })}
    {onenter}
  />
  <EditorDeviceTypes
    title={m.editor_micro_inverter_types()}
    none={m.editor_micro_inverter_types_none()}
    types={view.devices.microInverter.types}
    library={view.devices.microInverter.library}
    form={MICRO_INVERTER_FORM}
    entry={(microInverterType) => ({ microInverterType })}
    {onenter}
  />
{/if}
{#if view.level === "equipment"}
  <EditorEquipment offered={view.equipment} {onact} />
{/if}
{#if view.level === "strings" && view.wiring !== undefined}
  <EditorStrings
    wiring={view.wiring}
    warnings={view.warnings}
    {marked}
    {onact}
    {onenter}
    {onselect}
    {onhover}
  />
{/if}
