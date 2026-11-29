<!--
  A level's page (ADR 31 *Lists*, #941): its objects, and on the Modules level its module types
  apart from them (#957).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Entry, View } from "./editor.ts";
  import EditorList from "./EditorList.svelte";
  import EditorTypes from "./EditorTypes.svelte";

  let {
    view,
    onenter,
    onselect,
  }: { view: View; onenter: (entry: Entry) => void; onselect: (id: Id) => void } = $props();

  /** The level's rows but the module types, which show apart. */
  const rows = $derived(view.listed.filter(({ kind }) => kind !== "moduleType"));
  const types = $derived(view.listed.filter(({ kind }) => kind === "moduleType"));
</script>

<EditorList {rows} {onselect} />
{#if view.level === "modules"}
  <EditorTypes {types} library={view.library} {onenter} />
{/if}
