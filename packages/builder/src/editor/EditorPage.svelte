<!--
  One page of the inspector under its header (#928, #941): the root's levels, a level's objects
  with the Buildings level's ready roofs, or the selection's exact numbers with the ready dormers
  for one sloped roof face. What the editor offers as it opens shows on the page in place.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorLevels from "./EditorLevels.svelte";
  import EditorList from "./EditorList.svelte";
  import EditorReady from "./EditorReady.svelte";
  import EditorStart from "./EditorStart.svelte";

  let {
    view,
    current,
    drillable,
    onact,
    onenter,
    onselect,
  }: {
    /** What the page shows: the view it last showed, while it slides away. */
    view: View;
    /** It is the page in place, not one sliding away. */
    current: boolean;
    drillable: boolean;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    onselect: (id: Id) => void;
  } = $props();
</script>

<!-- Its parts keep their height: the page scrolls instead. -->
<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 scroll-fade-y *:shrink-0">
  {#if current}
    <EditorStart {view} {onact} />
  {/if}
  {#if view.inspected.length > 0}
    <EditorFields
      inspected={view.inspected}
      measured={view.measured}
      refused={view.refused}
      {onenter}
    />
    {#if view.dormers}
      <EditorReady kind="dormer" {onact} />
    {/if}
  {:else if view.level !== undefined}
    <EditorList rows={view.listed} {onselect} />
    {#if view.level === "buildings"}
      <EditorReady kind="roof" {onact} />
    {/if}
  {:else if drillable}
    <EditorLevels {onact} />
  {/if}
</div>
