<!--
  A level's page (ADR 31 *Lists*, #941): its objects, on the Modules level its module and optimizer
  types apart from them (#957, #969), and on the Strings level its inverters, inputs and strings
  (#959, #960).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorList from "./EditorList.svelte";
  import EditorStrings from "./EditorStrings.svelte";
  import EditorOptimizerTypes from "./EditorOptimizerTypes.svelte";
  import EditorTypes from "./EditorTypes.svelte";

  let {
    view,
    onact,
    onenter,
    onselect,
  }: {
    view: View;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    onselect: (id: Id) => void;
  } = $props();

  /** The level's rows but the module types, which show apart. */
  const rows = $derived(view.listed.filter(({ kind }) => kind !== "moduleType"));
  const types = $derived(view.listed.filter(({ kind }) => kind === "moduleType"));
</script>

<EditorList {rows} {onselect} />
{#if view.level === "modules"}
  <EditorTypes {types} library={view.library} {onenter} />
  <EditorOptimizerTypes types={view.optimizing.types} library={view.optimizing.library} {onenter} />
{/if}
{#if view.level === "strings" && view.wiring !== undefined}
  <EditorStrings wiring={view.wiring} {onact} {onenter} {onselect} />
{/if}
