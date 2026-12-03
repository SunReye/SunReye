<!--
  The one chip over the view bar that asks or offers what comes next (ADR 35 *Zones*): Gebäude
  zeichnen's question whether a rectangle joins the house it stands against (#1036), else the roof
  of the building just drawn (#1035), else the next step a selected roof face offers (#1027).
-->
<script lang="ts">
  import type { Action, Entry, View } from "./editor.ts";
  import EditorJoining from "./EditorJoining.svelte";
  import EditorNextStep from "./EditorNextStep.svelte";
  import type { NextStep } from "./next-step.ts";
  import EditorRoofChip from "./EditorRoofChip.svelte";

  let {
    view,
    onact,
    onnext,
    onenter,
  }: {
    view: View;
    onact: (action: Action) => void;
    /** The next step's chip was pressed: its action, to its owner's level first. */
    onnext: (action: NextStep["action"]) => void;
    /** A roof was pressed on the new building's chip. */
    onenter: (entry: Entry) => void;
  } = $props();

  /** The building just drawn and the roof it has: it is selected, as itself or as its part. */
  const fresh = $derived(
    view.inspected.find(({ building }) => building !== undefined && building === view.fresh),
  );

  const next = $derived(
    view.next !== undefined && view.time?.docked !== true && view.mode !== "wire"
      ? view.next
      : undefined,
  );
</script>

{#if view.asking === true}
  <EditorJoining {onact} />
{:else if fresh?.building !== undefined && fresh.roofing?.roof !== undefined}
  <EditorRoofChip building={fresh.building} roof={fresh.roofing.roof} {onenter} />
{:else if next !== undefined}
  <EditorNextStep {next} {onnext} />
{/if}
