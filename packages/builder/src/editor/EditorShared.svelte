<!--
  What several selected objects share (ADR 35 *The inspector*, #1026): the values `set` takes for
  all of them, each shown once and "gemischt" where they differ. A choice or a tick is one `set` of
  every id, one undo step.
-->
<script lang="ts">
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { m } from "../paraglide/messages.js";
  import type { Entry, View } from "./editor.ts";
  import EditorChoice from "./EditorChoice.svelte";
  import EditorColours from "./EditorColours.svelte";
  import EditorCovering from "./EditorCovering.svelte";
  import EditorSharedModules from "./EditorSharedModules.svelte";
  import EditorSharedNumber from "./EditorSharedNumber.svelte";
  import {
    CAR_SWATCHES,
    coloured,
    covered,
    FENCE_FINISHES,
    finished,
    LIGHTS,
    lit,
    marked,
    painted,
    ROOF_SWATCHES,
    SURFACE_FINISHES,
    WALL_SWATCHES,
  } from "./properties.ts";
  import type { Same, Shared } from "./shared.ts";

  let {
    shared,
    types,
    onenter,
  }: {
    shared: Shared;
    /** The document's module types. */
    types: View["types"];
    onenter: (entry: Entry) => void;
  } = $props();

  const { ids } = $derived(shared);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }

  /** Each of `words` as a choice. */
  const choices = (words: Readonly<Record<string, () => string>>) =>
    Object.entries(words).map(([value, label]) => ({ value, label: label() }));
</script>

{#snippet mark(property: "open" | "pitchConfirmed", label: string, same: Same<boolean>)}
  <label class="flex min-h-11 items-center gap-3 px-1 text-sm">
    <Checkbox
      checked={same.value ?? false}
      indeterminate={same.mixed}
      onCheckedChange={(next) => {
        send(marked(ids, property, next));
      }}
    />
    {label}
    {#if same.mixed}
      <span class="text-muted-foreground">· {m.editor_mixed()}</span>
    {/if}
  </label>
{/snippet}

{#if shared.kind === "part"}
  <EditorColours
    title={m.editor_property_roof_colour()}
    swatches={ROOF_SWATCHES}
    current={shared.roofColour.value}
    mixed={shared.roofColour.mixed}
    onchoose={(chosen) => {
      send(coloured(ids, "roofColour", chosen));
    }}
  />
  <EditorColours
    title={m.editor_property_wall_colour()}
    swatches={WALL_SWATCHES}
    current={shared.wallColour.value}
    mixed={shared.wallColour.mixed}
    onchoose={(chosen) => {
      send(coloured(ids, "wallColour", chosen));
    }}
  />
  {@render mark("open", m.editor_property_open(), shared.open)}
{:else if shared.kind === "face"}
  <EditorCovering
    current={shared.covering.value}
    mixed={shared.covering.mixed}
    onchoose={(chosen) => {
      send(covered(ids, chosen));
    }}
  />
  {@render mark("pitchConfirmed", m.editor_property_pitch_confirmed(), shared.pitchConfirmed)}
  <EditorSharedNumber
    label={m.editor_setback()}
    same={shared.setback}
    digits={2}
    unit="m"
    ontype={(value) => {
      onenter({ ids, property: "setback", value });
    }}
  />
{:else if shared.kind === "module" || shared.kind === "moduleField" || shared.kind === "rackField"}
  <EditorSharedModules {shared} {types} {onenter} />
{:else if shared.kind === "carPlace"}
  <EditorColours
    title={m.editor_property_car_colour()}
    swatches={CAR_SWATCHES}
    plain={m.editor_swatch_default()}
    current={shared.colour.value}
    mixed={shared.colour.mixed}
    onchoose={(chosen) => {
      send(painted(ids, chosen));
    }}
  />
{:else if shared.kind === "opening"}
  <EditorChoice
    title={m.editor_property_light()}
    choices={LIGHTS().map(([value, label]) => ({ value, label }))}
    current={shared.light.value}
    mixed={shared.light.mixed}
    onchoose={(chosen) => {
      const light = LIGHTS().find(([value]) => value === chosen)?.[0];

      if (light !== undefined) send(lit(ids, light));
    }}
  />
{:else}
  <EditorChoice
    title={shared.kind === "fence"
      ? m.editor_property_fence_finish()
      : m.editor_property_surface_finish()}
    choices={choices(shared.kind === "fence" ? FENCE_FINISHES : SURFACE_FINISHES)}
    current={shared.finish.value}
    mixed={shared.finish.mixed}
    onchoose={(chosen) => {
      send(finished(ids, chosen));
    }}
  />
{/if}
