<!--
  What several parts or roof faces share (ADR 35 *The inspector*, #1026): a part's colours and open
  mark, a face's covering, confirmed pitch and setback. Each is one `set` of every id, one undo
  step; "gemischt" where they differ.
-->
<script lang="ts">
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorColours from "./EditorColours.svelte";
  import EditorCovering from "./EditorCovering.svelte";
  import EditorSharedNumber from "./EditorSharedNumber.svelte";
  import { coloured, covered, marked, ROOF_SWATCHES, WALL_SWATCHES } from "./properties.ts";
  import type { Same, Shared } from "./shared.ts";

  let {
    shared,
    onenter,
  }: {
    shared: Extract<Shared, { readonly kind: "part" | "face" }>;
    onenter: (entry: Entry) => void;
  } = $props();

  const { ids } = $derived(shared);

  function send(entry: Entry | undefined): void {
    if (entry !== undefined) onenter(entry);
  }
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
{:else}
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
{/if}
