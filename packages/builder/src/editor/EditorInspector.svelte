<!--
  The inspector (ADR 35 *Layout*, #928, #941): the drill-in's levels on its push, each under the
  drill-in's header. The root lists the levels, each choosing the filter (ADR 31); a level lists
  its objects, with the Buildings level's ready roofs; the selection's level shows its exact
  numbers, and the ready dormers for one sloped roof face. Back drills out one step at a time. The
  foot holds redo, the day and Save. On a phone and a portrait tablet it is a sheet (#929).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import DrillHeader from "../components/drill-in/drill-header.svelte";
  import DrillPush from "../components/drill-in/drill-push.svelte";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFoot from "./EditorFoot.svelte";
  import EditorPage from "./EditorPage.svelte";
  import EditorSheet from "./EditorSheet.svelte";
  import { titlesOf, type Titles } from "./row-words.ts";
  import { lendErtragNote } from "./ertrag-note.ts";
  import { lendSunPath, type LentSun } from "./sun-lend.ts";

  let {
    view,
    refusal,
    drillable,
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
    refusal: (code: string) => string;
    /** The host has levels to drill into. */
    drillable: boolean;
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

  /** The page `view` shows: the selection's, else its level's, else the root. */
  const keyOf = (shown: View): string =>
    shown.inspected.length > 0
      ? `object:${shown.selection.join(",")}`
      : `level:${shown.level ?? "root"}`;

  const key = $derived(keyOf(view));

  /** How deep the page is: the root, a level, the selection under its level. */
  const depthOf = (shown: View): number =>
    (shown.inspected.length > 0 ? 1 : 0) + (shown.level === undefined ? 0 : 1);

  const up = $derived(
    view.inspected.length > 0
      ? `level:${view.level ?? "root"}`
      : view.level === undefined
        ? null
        : "level:root",
  );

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
      <EditorPage view={at} current={shown === key} {drillable} {onact} {onenter} {onselect} />
    {/snippet}
  </DrillPush>
  <EditorFoot
    {view}
    {refusal}
    {onact}
    onday={(day) => {
      onenter({ day });
    }}
  />
</EditorSheet>
