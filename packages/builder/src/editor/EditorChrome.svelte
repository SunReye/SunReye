<!--
  The canvas's own controls (ADR 35 *Layout*, #1019): the level switcher at its top left, the
  document's undo, redo and, beside a column inspector, Save at its top right, the mode rail down its left. Over a pulled-up
  sheet the rail is not drawn.
-->
<script lang="ts">
  import type { BakePrompt } from "./bake-prompt.ts";
  import type { Action, View } from "./editor.ts";
  import EditorBake from "./EditorBake.svelte";
  import EditorLevelSwitch from "./EditorLevelSwitch.svelte";
  import EditorRail from "./EditorRail.svelte";
  import EditorDocument from "./EditorDocument.svelte";
  import { layout } from "./layout.svelte.ts";

  /** The canvas width in pixels below which the level switcher is one button. */
  const NARROW = 820;

  let {
    view,
    lower,
    refusal,
    baking,
    onact,
    onday,
  }: {
    view: View;
    /** The rail shows: no pulled-up sheet takes its place. */
    lower: boolean;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    baking?: BakePrompt | undefined;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();

  /** The canvases' width: the level switcher is one button where it does not fit. */
  let width = $state(0);
</script>

<div class="pointer-events-none absolute inset-0 *:pointer-events-auto" bind:clientWidth={width}>
  {#if view.level !== undefined}
    <EditorLevelSwitch level={view.level} narrow={layout.phone || width < NARROW} {onact} />
  {/if}
  {#if !layout.phone}
    <EditorDocument {view} {refusal} {onact} {onday} />
  {/if}
  {#if lower}
    <EditorRail {view} touch={layout.touch} {onact} />
  {/if}
</div>
<EditorBake prompt={baking} />
