<!--
  The new building's roof, asked for beside it (ADR 35 *The roof chooser*, #1035): Gebäude zeichnen
  stands a Satteldach, and the five main roofs, each by its picture, and "First drehen" wait in a
  chip until the next click elsewhere; one pressed reshapes the building at once, as the page's
  chooser does.
-->
<script lang="ts">
  import type { Id, ReadyRoof } from "@sunreye/scene";
  import { m } from "../paraglide/messages.js";
  import EditorChipBar from "./EditorChipBar.svelte";
  import EditorRoofTiles from "./EditorRoofTiles.svelte";
  import EditorRoofTurn from "./EditorRoofTurn.svelte";
  import { CHOICES } from "./roof-choices.ts";
  import type { Entry } from "./entries.ts";

  let {
    building,
    roof,
    onenter,
  }: {
    building: Id;
    /** The roof the building has now. */
    roof: ReadyRoof;
    onenter: (entry: Entry) => void;
  } = $props();
</script>

{#snippet choice()}
  <EditorRoofTiles
    label={m.editor_roof_form()}
    roofs={CHOICES}
    {roof}
    pictured="beside"
    onpick={(next) => {
      onenter({ roofChange: { building, roof: next } });
    }}
  />
{/snippet}

{#snippet turn()}
  <EditorRoofTurn {building} {roof} inChip {onenter} />
{/snippet}

<EditorChipBar label={m.editor_roof_form()} role="toolbar" scrolls groups={[choice, turn]} />
