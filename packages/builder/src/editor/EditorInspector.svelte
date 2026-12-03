<!--
  The inspector (ADR 35 *Layout*, #928, #941, #1019): the level in force, chosen on the canvas's
  level switcher, lists its objects with the Buildings level's ready roofs; the selection's page
  pushes over it with its exact numbers, and the ready dormers for one sloped roof face. Back
  returns to the list. The document's controls are the canvas's. On a phone and a portrait tablet
  it is a sheet (#929).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import DrillHeader from "../components/drill-in/drill-header.svelte";
  import DrillPush from "../components/drill-in/drill-push.svelte";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorPage from "./EditorPage.svelte";
  import EditorSheet from "./EditorSheet.svelte";
  import { titlesOf, type Titles } from "./row-words.ts";
  import { lendErtragNote } from "./ertrag-note.ts";
  import { lendSunPath, type LentSun } from "./sun-lend.ts";

  let {
    view,
    note,
    sun,
    horizon,
    sheeted,
    open,
    onopen,
    onact,
    onenter,
    onselect,
  }: {
    view: View;
    /** Why the host has no year's run yet, in its words: the Ertrag level shows it. */
    note?: string | undefined;
    /** The sun's paths over the plant and the far horizon: the Ertrag level's sun path. */
    sun?: LentSun["sun"];
    horizon?: LentSun["horizon"];
    /** The inspector is a sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** A row of a level's list was clicked. */
    onselect: (id: Id) => void;
  } = $props();

  lendErtragNote(() => note);

  lendSunPath(() => ({ sun, horizon }));

  /** The page `view` shows: the selection's, else its level's list. */
  const keyOf = (shown: View): string =>
    shown.inspected.length > 0
      ? `object:${shown.selection.join(",")}`
      : `level:${shown.level ?? "none"}`;

  const key = $derived(keyOf(view));

  /** How deep the page is: a level's list, the selection under it. */
  const depthOf = (shown: View): number => (shown.inspected.length > 0 ? 1 : 0);

  const up = $derived(view.inspected.length > 0 ? `level:${view.level ?? "none"}` : null);

  // The view each page last showed: one sliding away stays as it was, as the selection it shows
  // is already gone from the view when Back drills out.
  const seen = new Map<string, { readonly view: View; readonly titles: Titles }>();

  /** The page in place, with its titles. */
  const current = $derived({ view, titles: titlesOf(view) });

  $effect.pre(() => {
    seen.set(key, current);
  });
</script>

<EditorSheet {sheeted} {open} {onopen}>
  <DrillPush
    at={key}
    depth={depthOf(view)}
    {up}
    onback={() => {
      onact("back");
    }}
    class="min-h-0 flex-1 grid-rows-[minmax(0,1fr)]"
  >
    {#snippet children(shown)}
      {@const { view: at, titles } = shown === key ? current : (seen.get(shown) ?? current)}
      {@const { title, back } = titles}
      <DrillHeader
        {back}
        {title}
        onback={() => {
          onact("back");
        }}
      />
      <EditorPage view={at} current={shown === key} {onact} {onenter} {onselect} />
    {/snippet}
  </DrillPush>
</EditorSheet>
