<!--
  One page of the inspector under its header (#928, #941): the root's levels, a level's objects
  with the Buildings level's ready roofs and openings, or the selection's exact numbers with the
  ready dormers for one sloped roof face, the openings and the balcony for a building, a part or
  what stands on its walls, and a roof chimney for a roof face or a roof item where the filter
  picks roof items.
  What the editor offers as it opens shows on the page in place.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorAdds from "./EditorAdds.svelte";
  import EditorGround from "./EditorGround.svelte";
  import EditorFields from "./EditorFields.svelte";
  import EditorLevels from "./EditorLevels.svelte";
  import EditorLevel from "./EditorLevel.svelte";
  import EditorReady from "./EditorReady.svelte";
  import EditorRoofAdds from "./EditorRoofAdds.svelte";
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

  const selected = $derived(view.inspected.length > 0);

  /** The Buildings level's list shows: the ready roofs and the openings are added from it. */
  const buildings = $derived(!selected && view.level === "buildings");

  /** What the openings are added on is selected: a building, a part, or an opening or a balcony
   * of one. */
  const walled = $derived(
    view.inspected.length === 1 &&
      view.inspected.every(({ kind }) => ["building", "part", "opening", "balcony"].includes(kind)),
  );

  /** The Surroundings level's list shows: the obstacles are added from it. */
  const surroundings = $derived(!selected && view.level === "surroundings" && view.obstacles);

  const dormers = $derived(selected && view.dormers);
  const openings = $derived(view.openings && (walled || buildings));
</script>

<!-- Its parts keep their height: the page scrolls instead. -->
<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 scroll-fade-y *:shrink-0">
  {#if current}
    <EditorStart {view} {onact} />
  {/if}
  {#if selected}
    <EditorFields
      inspected={view.inspected}
      measured={view.measured}
      refused={view.refused}
      {onenter}
    />
  {:else if view.level !== undefined}
    <EditorLevel {view} {onenter} {onselect} />
  {:else if drillable}
    <EditorLevels {onact} />
  {/if}
  {#if dormers}
    <EditorReady kind="dormer" {onact} />
  {/if}
  {#if openings}
    <EditorAdds {onact} />
  {/if}
  {#if view.roofItems}
    <EditorRoofAdds {onact} />
  {/if}
  {#if buildings}
    <EditorReady kind="roof" {onact} />
  {/if}
  {#if surroundings}
    <EditorGround {onact} />
  {/if}
</div>
