<!--
  The canvas's own controls (ADR 35 *Layout*, #1019): the level switcher at its top left, the
  document's undo, redo and Save at its top right, the mode rail down its left. Over a pulled-up
  sheet the rail is not drawn.
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import EditorLevelSwitch from "./EditorLevelSwitch.svelte";
  import EditorRail from "./EditorRail.svelte";
  import EditorSave from "./EditorSave.svelte";
  import { layout } from "./layout.svelte.ts";

  /** The canvas width in pixels below which the level switcher is one button. */
  const NARROW = 820;

  let {
    view,
    width,
    lower,
    refusal,
    both,
    onact,
    onday,
  }: {
    view: View;
    /** The canvases' width. */
    width: number;
    /** The rail shows: no pulled-up sheet takes its place. */
    lower: boolean;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    /** The Plan and the 3D camera side by side. */
    both: boolean;
    onact: (action: Action) => void;
    onday: (day: string) => void;
  } = $props();
</script>

{#if view.level !== undefined}
  <EditorLevelSwitch level={view.level} narrow={layout.phone || width < NARROW} {onact} />
{/if}
<EditorSave {view} {refusal} {both} {onact} {onday} />
{#if lower}
  <EditorRail {view} touch={layout.touch} {onact} />
{/if}
