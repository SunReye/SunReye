<!--
  The inspector (ADR 35 *Layout*, #928): the drill-in levels, each choosing the filter (ADR 31);
  the selection's exact numbers once something is picked, and the ready dormers for one sloped
  roof face; the Buildings level's ready roofs to add; and the foot with redo, the day and Save.
  Back drills out one step at a time. On a phone and a portrait tablet it is a sheet (#929).
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorFoot from "./EditorFoot.svelte";
  import EditorHeader from "./EditorHeader.svelte";
  import EditorLevels from "./EditorLevels.svelte";
  import EditorReady from "./EditorReady.svelte";
  import EditorSheet from "./EditorSheet.svelte";
  import EditorStart from "./EditorStart.svelte";

  let {
    view,
    refusal,
    drillable,
    sheeted,
    open,
    onopen,
    onact,
    onenter,
  }: {
    view: View;
    refusal: (code: string) => string;
    /** The host has levels to drill into. */
    drillable: boolean;
    /** The inspector is a sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
  } = $props();
</script>

<EditorSheet {sheeted} {open} {onopen}>
  {#snippet header()}
    <EditorHeader
      level={view.level}
      backable={view.selection.length > 0 || view.level !== undefined}
      onback={() => {
        onact("back");
      }}
    />
  {/snippet}
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
    <EditorStart {view} {onact} />
    {#if view.inspected.length > 0}
      <EditorFields inspected={view.inspected} {onenter} />
      {#if view.dormers}
        <EditorReady kind="dormer" {onact} />
      {/if}
    {:else if view.level === undefined && drillable}
      <EditorLevels {onact} />
    {:else if view.level === "buildings"}
      <EditorReady kind="roof" {onact} />
    {:else if view.level !== undefined}
      <p class="text-sm text-muted-foreground">{m.editor_level_empty()}</p>
    {/if}
  </div>
  <EditorFoot
    {view}
    {refusal}
    {onact}
    onday={(day) => {
      onenter({ day });
    }}
  />
</EditorSheet>
