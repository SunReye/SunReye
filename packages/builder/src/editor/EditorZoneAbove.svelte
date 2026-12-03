<!--
  What stands above the view bar (ADR 35 *Zones*, #1020), only while there is one: Ertrag's docked
  time bar (#1003, #1021; on a phone it is in the view drawer, #1029), or Wire's toolbar and its bar
  naming the string a drag made (#960, #1023), or Gebäude zeichnen's question against a house
  (#1036), or else the next step a selected roof face offers (#1027).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import type { TimeAsked } from "./time.ts";
  import EditorJoining from "./EditorJoining.svelte";
  import EditorNextStep from "./EditorNextStep.svelte";
  import EditorRoofChip from "./EditorRoofChip.svelte";
  import type { NextStep } from "./next-step.ts";
  import EditorTimeBar from "./EditorTimeBar.svelte";
  import EditorWired from "./EditorWired.svelte";
  import EditorWiring from "./EditorWiring.svelte";
  import { layout } from "./layout.svelte.ts";

  let {
    view,
    onact,
    ontime,
    onnext,
    onenter,
  }: {
    view: View;
    onact: (action: Action) => void;
    ontime: (asked: TimeAsked) => void;
    /** The next step's chip was pressed: its action, to its owner's level first. */
    onnext: (action: NextStep["action"]) => void;
    /** A roof was pressed on the new building's chip. */
    onenter: (entry: Entry) => void;
  } = $props();

  /** The roof the building just drawn has: it is selected, as itself or as its part. */
  const fresh = $derived(
    view.fresh === undefined
      ? undefined
      : view.inspected.find(({ building }) => building === view.fresh)?.roofing?.roof,
  );
</script>

<div class="flex min-w-0 flex-col items-center gap-2 *:pointer-events-auto">
  {#if view.time?.docked === true && !layout.phone}
    <EditorTimeBar time={view.time} {ontime} />
  {/if}
  <EditorWiring {view} {onact} />
  <EditorWired {view} {onact} />
  {#if view.asking === true}
    <EditorJoining {onact} />
  {:else if view.fresh !== undefined && fresh !== undefined}
    <EditorRoofChip building={view.fresh} roof={fresh} {onenter} />
  {:else if view.next !== undefined && view.time?.docked !== true && view.mode !== "wire"}
    <EditorNextStep next={view.next} {onnext} />
  {/if}
</div>
