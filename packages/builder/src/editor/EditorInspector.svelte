<!--
  The inspector (ADR 35 *Layout*, #928): the drill-in levels, each choosing the filter (ADR 31);
  the selection's exact numbers once something is picked, and the ready dormers for one sloped
  roof face; the Buildings level's ready roofs to add; and the foot with redo, the day and Save.
  Back drills out one step at a time.
-->
<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorFields from "./EditorFields.svelte";
  import EditorFoot from "./EditorFoot.svelte";
  import EditorStart from "./EditorStart.svelte";
  import EditorReady from "./EditorReady.svelte";
  import type { Level } from "./surfaces.ts";

  let {
    view,
    refusal,
    drillable,
    onact,
    onenter,
  }: {
    view: View;
    refusal: (code: string) => string;
    /** The host has levels to drill into. */
    drillable: boolean;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
  } = $props();

  const LEVELS = [
    ["buildings", m.editor_level_buildings],
    ["surroundings", m.editor_level_surroundings],
    ["equipment", m.editor_level_equipment],
    ["modules", m.editor_level_modules],
    ["strings", m.editor_level_strings],
  ] as const satisfies readonly (readonly [Level, () => string])[];

  /** The level's name, or the inspector's at its root. */
  const title = $derived(
    LEVELS.find(([level]) => level === view.level)?.[1]() ?? m.editor_inspector(),
  );

  /** There is somewhere to go back to: the selection's level, or the root. */
  const backable = $derived(view.selection.length > 0 || view.level !== undefined);
</script>

<aside
  aria-label={m.editor_inspector()}
  class="flex min-h-0 flex-col border-border/60 bg-background/80 backdrop-blur max-md:h-2/5 max-md:border-t md:w-80 md:border-l"
>
  <header class="flex h-12 shrink-0 items-center gap-1 border-b border-border/60 px-2">
    {#if backable}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={m.editor_back()}
        onclick={() => {
          onact("back");
        }}
      >
        <ChevronLeft />
      </Button>
    {/if}
    <h2 class="px-1 text-sm font-semibold">{title}</h2>
  </header>
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
    <EditorStart {view} {onact} />
    {#if view.inspected.length > 0}
      <EditorFields inspected={view.inspected} {onenter} />
      {#if view.dormers}
        <EditorReady kind="dormer" {onact} />
      {/if}
    {:else if view.level === undefined && drillable}
      <nav class="flex flex-col">
        {#each LEVELS as [level, label] (level)}
          <Button
            variant="ghost"
            class="justify-between"
            onclick={() => {
              onact(`level.${level}`);
            }}
          >
            {label()}
            <ChevronRight />
          </Button>
        {/each}
      </nav>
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
</aside>
