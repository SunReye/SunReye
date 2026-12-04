<!--
  One page of the inspector under its head (#928, #941, #1025): a level's objects, or a kind of
  what stands on a building, or the selection's exact numbers and what stands on it. What the
  editor offers as it opens shows on the page in place. Every add is a "＋": the list's in its head,
  a page's beside what stands on it; the surroundings' own action of the host stays in its list.
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorSite from "./EditorSite.svelte";
  import EditorKindList from "./EditorKindList.svelte";
  import EditorLevel from "./EditorLevel.svelte";
  import EditorInspected from "./EditorInspected.svelte";
  import EditorStart from "./EditorStart.svelte";
  import type { Kinded } from "./page-head.ts";
  import { rowsOfKind, type Count, type Marked } from "./row-groups.ts";

  let {
    view,
    kinded,
    current,
    traceable = false,
    peeking = false,
    marked,
    onact,
    onenter,
    onselect,
    onhover,
    ondrill,
  }: {
    /** What the page shows: the view it last showed, while it slides away. */
    view: View;
    /** The kind of what stands on a building it lists, where it is that page. */
    kinded?: Kinded | undefined;
    /** It is the page in place, not one sliding away. */
    current: boolean;
    /** The host lends an aerial image: an empty scene offers to trace the house on it. */
    traceable?: boolean;
    /** A sheet peeks: its body cannot be reached. */
    peeking?: boolean;
    /** The objects whose rows are marked in a list: the selection's, or what Back came from. */
    marked: Marked;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => boolean | void;
    onselect: (id: Id) => void;
    onhover: (id: Id | undefined) => void;
    ondrill: (count: Count) => void;
  } = $props();

  const selected = $derived(view.inspected.length > 0);
</script>

<!-- Its parts keep their height: the page scrolls instead. -->
<div
  class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 scroll-fade-y *:shrink-0"
  inert={peeking}
>
  {#if current}
    <EditorStart {view} {traceable} {onact} />
  {/if}
  {#if kinded !== undefined}
    <EditorKindList
      rows={rowsOfKind(view.listed, kinded.building, kinded.name)}
      {marked}
      {onselect}
      {onhover}
    />
  {:else if selected}
    <EditorInspected {view} {onact} {onenter} {onselect} {ondrill} {onhover} />
  {:else if view.level !== undefined}
    <EditorLevel {view} {marked} {onact} {onenter} {onselect} {onhover} {ondrill} />
  {/if}
  {#if kinded === undefined && !selected && view.level === "surroundings" && view.obstacles}
    <EditorSite />
  {/if}
</div>
