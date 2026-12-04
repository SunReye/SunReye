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
  import EditorEquipment from "./EditorEquipment.svelte";
  import EditorErtrag from "./EditorErtrag.svelte";
  import EditorTypes from "./EditorTypes.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Count, Marked } from "./row-groups.ts";
  import { MICRO_INVERTER_FORM, MODULE_FORM, OPTIMIZER_FORM } from "./type-forms.ts";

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
    marked: Marked;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => boolean | void;
    onselect: (id: View["selection"][number]) => void;
    onhover: (id?: View["selection"][number]) => void;
    ondrill: (count: Count) => void;
  } = $props();

  const types = $derived(
    view.listed.flatMap(({ id, kind, label }) =>
      kind === "moduleType" && label ? [{ id, name: label }] : [],
    ),
  );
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
  <EditorTypes
    title={m.editor_module_types()}
    add={m.editor_module_type_add()}
    none={m.editor_module_types_none()}
    {types}
    options={view.library.map((value) => ({ value, label: value.name }))}
    form={MODULE_FORM}
    entry={(moduleType) => ({ moduleType })}
    {onenter}
  />
  <EditorTypes
    title={m.editor_optimizer_types()}
    add={m.editor_optimizer_type_add()}
    none={m.editor_optimizer_types_none()}
    types={view.devices.optimizer.types}
    options={view.devices.optimizer.library.map((value) => ({
      value,
      label: `${value.maker} ${value.model}`,
    }))}
    form={OPTIMIZER_FORM}
    entry={(optimizerType) => ({ optimizerType })}
    {onenter}
  />
  <EditorTypes
    title={m.editor_micro_inverter_types()}
    add={m.editor_micro_inverter_type_add()}
    none={m.editor_micro_inverter_types_none()}
    types={view.devices.microInverter.types}
    options={view.devices.microInverter.library.map((value) => ({
      value,
      label: `${value.maker} ${value.model}`,
    }))}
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
