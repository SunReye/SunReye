<!--
  What several selected objects share (ADR 35 *The inspector*, #1026): the values `set` takes for
  all of them, each shown once and "gemischt" where they differ. A choice or a tick is one `set` of
  every id, one undo step.
-->
<script lang="ts">
  import type { Entry, View } from "./editor.ts";
  import EditorSharedBuilding from "./EditorSharedBuilding.svelte";
  import EditorSharedItems from "./EditorSharedItems.svelte";
  import EditorSharedModules from "./EditorSharedModules.svelte";
  import type { Shared } from "./shared.ts";

  let {
    shared,
    types,
    onenter,
  }: {
    shared: Shared;
    /** The document's module types. */
    types: View["types"];
    onenter: (entry: Entry) => void;
  } = $props();
</script>

{#if shared.kind === "part" || shared.kind === "face"}
  <EditorSharedBuilding {shared} {onenter} />
{:else if shared.kind === "module" || shared.kind === "moduleField" || shared.kind === "rackField"}
  <EditorSharedModules {shared} {types} {onenter} />
{:else}
  <EditorSharedItems {shared} {onenter} />
{/if}
