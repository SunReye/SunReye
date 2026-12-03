<!--
  What a building with a ready roof offers (ADR 35 *The roof chooser*, #1035): the five main roofs
  by word and picture, the others behind "Weitere Dachformen", "First drehen", and the warning
  where the change would remove modules.
-->
<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import type { Id, ReadyRoof } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./entries.ts";
  import EditorRoofAsk from "./EditorRoofAsk.svelte";
  import EditorRoofMore from "./EditorRoofMore.svelte";
  import EditorRoofTiles from "./EditorRoofTiles.svelte";
  import type { Asked } from "./roof-change.ts";
  import { CHOICES, turns } from "./roof-choices.ts";

  let {
    building,
    roof,
    asked,
    onenter,
  }: {
    building: Id;
    roof: ReadyRoof;
    /** The roof change waiting for a yes; one of another building is not shown. */
    asked: Asked | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  const waiting = $derived(asked?.change.building === building ? asked : undefined);

  function pick(next: ReadyRoof): void {
    onenter({ roofChange: { building, roof: next } });
  }
</script>

<EditorRoofTiles label={m.editor_roof_form()} roofs={CHOICES} {roof} pictured onpick={pick} />
<EditorRoofMore {roof} onpick={pick} />
<Button
  variant="outline"
  size="sm"
  class="self-start"
  disabled={!turns(roof)}
  onclick={() => {
    onenter({ roofChange: { building, turnRidge: true } });
  }}
>
  <RotateCw />
  {m.editor_roof_turn()}
</Button>
{#if waiting !== undefined}
  <EditorRoofAsk
    asked={waiting}
    onanswer={(go) => {
      onenter({ roofAnswer: go ? "go" : "stay" });
    }}
  />
{/if}
