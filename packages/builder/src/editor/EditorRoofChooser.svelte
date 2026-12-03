<!--
  A building's roof shape on its page (ADR 35 *The roof chooser*, #1035): the five main roofs by
  word and picture, the others behind "Weitere Dachformen", and "First drehen". The building
  changes as a roof is pressed; one that would remove modules says how many first. A building no
  ready roof made shows "Frei" and no choice.
-->
<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import type { Id, ReadyRoof } from "@sunreye/scene";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Entry } from "./editor.ts";
  import EditorRoofAsk from "./EditorRoofAsk.svelte";
  import EditorRoofTiles from "./EditorRoofTiles.svelte";
  import { CHOICES, OTHERS, turns } from "./roof-choices.ts";
  import type { Asked, Roofing } from "./roof-change.ts";

  let {
    building,
    roofing,
    asked,
    onenter,
  }: {
    building: Id;
    roofing: Roofing;
    /** The roof change waiting for a yes; one of another building is not shown. */
    asked: Asked | undefined;
    onenter: (entry: Entry) => void;
  } = $props();

  const { roof } = $derived(roofing);

  /** The other roofs are folded away unless the person opened them or the roof is one of them. */
  let opened = $state<boolean>();

  const more = $derived(opened ?? (roof !== undefined && OTHERS.some((each) => each === roof)));

  const waiting = $derived(asked?.change.building === building ? asked : undefined);

  function pick(next: ReadyRoof): void {
    onenter({ roofChange: { building, roof: next } });
  }
</script>

<div class="flex flex-col gap-1.5">
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{m.editor_roof_form()}</h3>
  {#if roof === undefined}
    <p class="px-1 text-sm">{m.editor_roof_free()}</p>
  {:else}
    <EditorRoofTiles label={m.editor_roof_form()} roofs={CHOICES} {roof} pictured onpick={pick} />
    <div class="flex flex-wrap items-center justify-between gap-2 px-1">
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={more}
        onclick={() => {
          opened = !more;
        }}
      >
        {m.editor_roof_more()}
        <ChevronDown class={more ? "rotate-180" : undefined} />
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={!turns(roof)}
        onclick={() => {
          onenter({ roofChange: { building, turnRidge: true } });
        }}
      >
        <RotateCw />
        {m.editor_roof_turn()}
      </Button>
    </div>
    {#if more}
      <EditorRoofTiles label={m.editor_roof_more()} roofs={OTHERS} {roof} onpick={pick} />
    {/if}
    {#if waiting !== undefined}
      <EditorRoofAsk
        asked={waiting}
        onanswer={(go) => {
          onenter({ roofAnswer: go ? "go" : "stay" });
        }}
      />
    {/if}
  {/if}
</div>
