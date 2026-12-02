<!--
  The selection on the inspector's page: on the Ertrag level, which edits nothing, a module's
  numbers alone, a face's being the map's (#1000, #1001); on every other level, what
  `EditorSelection` shows.
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorErtragModule from "./EditorErtragModule.svelte";
  import EditorSelection from "./EditorSelection.svelte";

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
</script>

{#if view.level !== "ertrag"}
  <EditorSelection {view} {onact} {onenter} />
{:else if one?.kind === "module"}
  <EditorErtragModule id={one.id} year={view.results?.year} />
{/if}
