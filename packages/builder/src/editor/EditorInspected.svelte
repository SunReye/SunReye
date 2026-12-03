<!--
  The selection on the inspector's page: a string's own page (#1027); on the Ertrag level, which edits nothing, a module's
  numbers and its sun path, a face's sun path, its numbers being the map's (#1000, #1001, #1002);
  on every other level, what `EditorSelection` shows.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorErtragModule from "./EditorErtragModule.svelte";
  import EditorSelection from "./EditorSelection.svelte";
  import EditorStringPage from "./EditorStringPage.svelte";
  import type { Count } from "./row-groups.ts";
  import EditorSunPath from "./EditorSunPath.svelte";

  let {
    view,
    onact,
    onenter,
    ondrill,
    onhover,
  }: {
    view: View;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    ondrill: (count: Count) => void;
    onhover: (id: Id | undefined) => void;
  } = $props();

  const one = $derived(view.inspected.length === 1 ? view.inspected[0] : undefined);
</script>

{#if one?.kind === "string" && view.wiring !== undefined}
  <EditorStringPage wiring={view.wiring} {onenter} />
{:else if view.level !== "ertrag"}
  <EditorSelection {view} {onact} {onenter} {ondrill} {onhover} />
{:else if one?.kind === "module"}
  <EditorErtragModule id={one.id} year={view.results?.year} />
  <EditorSunPath id={one.id} kind="module" answered={view.results?.year} />
{:else if one?.kind === "face"}
  <EditorSunPath id={one.id} kind="face" answered={view.results?.year} />
{/if}
