<!--
  The inspector (ADR 35 *Layout*, #928, #941, #1019): the level in force, chosen on the canvas's
  level switcher, lists its objects with the Buildings level's ready roofs; the selection's page
  pushes over it with its exact numbers, and the ready dormers for one sloped roof face. Back
  returns to the list. The document's controls are the canvas's. On a phone and a portrait tablet
  it is a sheet (#929).
-->
<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import DrillPush from "../components/drill-in/drill-push.svelte";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorPage from "./EditorPage.svelte";
  import EditorPageHead from "./EditorPageHead.svelte";
  import EditorSheet from "./EditorSheet.svelte";
  import type { Kinded } from "./page-head.ts";
  import type { Count } from "./row-groups.ts";
  import { lendErtragNote } from "./ertrag-note.ts";
  import { lendSunPath, type LentSun } from "./sun-lend.ts";

  let {
    view,
    note,
    sun,
    horizon,
    sheeted,
    traceable = false,
    open,
    onopen,
    onact,
    onenter,
    onselect,
    onhover,
    onmenu,
    refusal,
    onday,
  }: {
    view: View;
    /** Why the host has no year's run yet, in its words: the Ertrag level shows it. */
    note?: string | undefined;
    /** The sun's paths over the plant and the far horizon: the Ertrag level's sun path. */
    sun?: LentSun["sun"];
    horizon?: LentSun["horizon"];
    /** The inspector is a sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The host lends an aerial image to trace a house on: an empty scene offers to. */
    traceable?: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => boolean | void;
    /** A row of a level's list was clicked. */
    onselect: (id: Id) => void;
    /** The pointer is over a row's object, or off it. */
    onhover: (id: Id | undefined) => void;
    /** The page's "⋯" was pressed: the menu opens at this point of the canvases' frame. */
    onmenu: (at: [number, number]) => void;
    /** A refusal's code in the host's words (ADR 9): Save's popover says why a Save was not kept. */
    refusal: (code: string) => string;
    onday: (day: string) => void;
  } = $props();

  lendErtragNote(() => note);

  lendSunPath(() => ({ sun, horizon }));

  /** The page `view` shows without a kind open: the selection's, else its level's list. */
  const baseOf = (shown: View): string =>
    shown.inspected.length > 0
      ? `object:${shown.selection.join(",")}`
      : `level:${shown.level ?? "none"}`;

  /** A kind of what stands on a building, open over the page it was opened from. */
  let opened = $state<{ readonly kinded: Kinded; readonly from: string }>();

  // A selection or a level that changed closes it, from the canvas as from a row.
  $effect.pre(() => {
    if (opened !== undefined && opened.from !== baseOf(view)) opened = undefined;
  });

  const kinded = $derived(opened?.kinded);

  const keyOf = (shown: View, within: Kinded | undefined): string =>
    within === undefined
      ? baseOf(shown)
      : `kind:${within.building}:${within.name}:${baseOf(shown)}`;

  const key = $derived(keyOf(view, kinded));

  /** How deep the page is: a level's list, the selection or a kind under it, a kind under that. */
  const depthOf = (shown: View, within: Kinded | undefined): number =>
    Number(shown.inspected.length > 0) + Number(within !== undefined);

  const up = $derived(depthOf(view, kinded) === 0 ? null : upOf(view, kinded));

  function upOf(shown: View, within: Kinded | undefined): string {
    if (within !== undefined) return baseOf(shown);

    return `level:${shown.level ?? "none"}`;
  }

  // The view each page last showed: one sliding away stays as it was, as the selection it shows
  // is already gone from the view when Back drills out.
  const seen = new Map<string, { readonly view: View; readonly kinded: Kinded | undefined }>();

  /** The page in place. */
  const current = $derived({ view, kinded });

  $effect.pre(() => {
    seen.set(key, current);
  });

  const NONE: readonly Id[] = [];

  const level = $derived(view.level);

  /** What Back last left, on the level in force (ADR 35 *The inspector*): its rows stay marked in
   * the list until another selection or level. A mark, not a selection: nothing is outlined or
   * edited by it. A derived over the level, so that entering another level empties it; Back sets it. */
  let came = $derived({ level, ids: NONE });

  /** The rows marked: the selection's, else what Back came from. Another object selected hides
   * the mark, and a row clicked lets it go for good. */
  const marked = $derived(
    view.selection.length === 0 || view.selection.join() === came.ids.join()
      ? came.ids
      : view.selection,
  );

  function back(): void {
    if (opened !== undefined) {
      opened = undefined;

      return;
    }

    came = { level, ids: view.selection };
    onact("back");
  }

  function select(id: Id): void {
    came = { level, ids: NONE };
    onselect(id);
  }

  function drill({ building, name }: Count): void {
    opened = { kinded: { building, name }, from: baseOf(view) };
  }
</script>

<EditorSheet {sheeted} {open} {onopen} {view} {refusal} {onact} {onday}>
  <DrillPush
    at={key}
    depth={depthOf(view, kinded)}
    {up}
    onback={back}
    class="min-h-0 flex-1 grid-rows-[minmax(0,1fr)]"
  >
    {#snippet children(shown)}
      {@const at = shown === key ? current : (seen.get(shown) ?? current)}
      <EditorPageHead
        view={at.view}
        kinded={at.kinded}
        onback={back}
        {onact}
        {onenter}
        {onmenu}
        onopen={sheeted && !open ? () => onopen(true) : undefined}
      />
      <EditorPage
        view={at.view}
        kinded={at.kinded}
        current={shown === key}
        {traceable}
        {marked}
        peeking={sheeted && !open}
        {onact}
        {onenter}
        onselect={select}
        {onhover}
        ondrill={drill}
      />
    {/snippet}
  </DrillPush>
</EditorSheet>
