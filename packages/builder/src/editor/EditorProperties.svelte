<!--
  What one inspected object carries that no handle sizes (#944, ADR 35): a building's name, on its
  parts' pages too, a part's roof and wall colour from swatches or a custom colour and its open
  mark, a roof face's covering and whether its pitch was measured, a glass opening's night light.
  Each choice is one `set`, one undo step; the context menu's Properties drills the inspector here.
-->
<script lang="ts">
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import type { Inspected } from "./picking.ts";
  import EditorColours from "./EditorColours.svelte";
  import EditorCovering from "./EditorCovering.svelte";
  import EditorName from "./EditorName.svelte";
  import {
    coloured,
    covered,
    LIGHTS,
    lit,
    marked,
    ROOF_SWATCHES,
    WALL_SWATCHES,
  } from "./properties.ts";

  let { one, onenter }: { one: Inspected; onenter: (entry: Entry) => void } = $props();

  const values = $derived(one.values);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }
</script>

{#snippet mark(property: "open" | "pitchConfirmed", label: string, ticked: boolean)}
  <label class="flex min-h-11 items-center gap-3 px-1 text-sm">
    <Checkbox checked={ticked} onCheckedChange={(next) => send(marked(one.id, property, next))} />
    {label}
  </label>
{/snippet}

{#if one.building !== undefined}
  <EditorName building={one.building} name={one.name} {onenter} />
{/if}
{#if values?.kind === "part"}
  <EditorColours
    title={m.editor_property_roof_colour()}
    swatches={ROOF_SWATCHES}
    current={values.roofColour}
    onchoose={(chosen) => send(coloured(one.id, "roofColour", chosen))}
  />
  <EditorColours
    title={m.editor_property_wall_colour()}
    swatches={WALL_SWATCHES}
    current={values.wallColour}
    onchoose={(chosen) => send(coloured(one.id, "wallColour", chosen))}
  />
  {@render mark("open", m.editor_property_open(), values.open ?? false)}
{:else if values?.kind === "face"}
  <EditorCovering current={values.covering} onchoose={(chosen) => send(covered(one.id, chosen))} />
  {@render mark(
    "pitchConfirmed",
    m.editor_property_pitch_confirmed(),
    values.pitchConfirmed ?? false,
  )}
{:else if values?.kind === "opening" && values.light !== undefined}
  <div class="flex flex-col gap-1.5">
    <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_property_light()}</h3>
    <Segmented
      fill
      options={LIGHTS()}
      value={values.light}
      onchange={(chosen) => send(lit(one.id, chosen))}
      label={m.editor_property_light()}
    />
  </div>
{/if}
