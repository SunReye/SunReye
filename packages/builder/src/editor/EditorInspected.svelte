<!--
  The selection on the inspector's page: a string's or an AC circuit's own page (#1027); on the Ertrag level, which edits nothing, a module's
  numbers and its sun path, a face's sun path, its numbers being the map's (#1000, #1001, #1002);
  on every other level, what `EditorSelection` shows.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorCircuitPage from "./EditorCircuitPage.svelte";
  import EditorErtragModule from "./EditorErtragModule.svelte";
  import EditorSelection from "./EditorSelection.svelte";
  import EditorStringPage from "./EditorStringPage.svelte";
  import type { Count } from "./row-groups.ts";
  import EditorSunPath from "./EditorSunPath.svelte";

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
  const kind = $derived(one?.kind);
  const year = $derived(view.results?.year);

  /** The Strings level a string's page reads, where one string is selected. */
  const strung = $derived(kind === "string" ? view.wiring : undefined);
</script>

{#if strung !== undefined}
  <EditorStringPage wiring={strung} warnings={view.warnings} {onenter} />
{:else if one?.values?.kind === "acCircuit"}
  <EditorCircuitPage id={one.id} name={one.values.name} {onenter} />
{:else if view.level !== "ertrag"}
  <EditorSelection {view} {onact} {onenter} {onselect} {ondrill} {onhover} />
{:else if one !== undefined && kind === "module"}
  <EditorErtragModule id={one.id} {year} />
  <EditorSunPath id={one.id} kind="module" answered={year} />
{:else if one !== undefined && kind === "face"}
  <EditorSunPath id={one.id} kind="face" answered={year} />
{/if}
