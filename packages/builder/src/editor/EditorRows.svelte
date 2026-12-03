<!--
  A level's objects, or where it holds none what goes there and its one way to add (ADR 35 *An empty
  list*, #1028). The module types show apart, so they are not its rows.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import { emptyOf } from "./empty-list.ts";
  import EditorEmpty from "./EditorEmpty.svelte";
  import EditorList from "./EditorList.svelte";
  import type { Count } from "./row-groups.ts";

  let {
    view,
    marked,
    onact,
    onselect,
    onhover,
    ondrill,
  }: {
    view: View;
    /** The objects whose rows are marked. */
    marked: View["selection"];
    onact: (action: Action) => void;
    onselect: (id: View["selection"][number]) => void;
    onhover: (id?: View["selection"][number]) => void;
    ondrill: (count: Count) => void;
  } = $props();

  const empty = $derived(emptyOf(view));
  const rows = $derived(view.listed.filter(({ kind }) => kind !== "moduleType"));
</script>

{#if empty !== undefined}
  <EditorEmpty {empty} {onact} />
{:else if view.level !== "strings"}
  <EditorList
    {rows}
    warnings={view.warnings}
    counted={view.level === "buildings"}
    selection={marked}
    {onselect}
    {onhover}
    {ondrill}
    onremove={(id) => {
      onselect(id);
      onact("delete");
    }}
  />
{/if}
