<!--
  One canvas of the editor (ADR 32, #927): what the controller draws on it, what a press on it
  shows, and its views at its top right.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { Action, View } from "./editor.ts";
  import EditorPress from "./EditorPress.svelte";
  import EditorViews from "./EditorViews.svelte";
  import type { Asked } from "./views.ts";

  let {
    name,
    view,
    pressed,
    switchable,
    onact,
    onlook,
  }: {
    /** The host's name for the canvas: the camera it shows is the view state's by it. */
    name: string;
    view: View | undefined;
    /** The last press was on it: the box and the menu show over it. */
    pressed: boolean;
    /** Whether it switches between its cameras. */
    switchable: boolean;
    onact: (action: Action) => void;
    onlook: (asked: Asked) => void;
  } = $props();

  const seen = $derived(view?.cameras[name]);
</script>

<div class="relative min-h-0 min-w-0">
  <canvas class="block size-full touch-none" data-camera={name} aria-label={m.editor_canvas()}
  ></canvas>
  {#if view !== undefined && pressed}
    <EditorPress {view} {onact} />
  {/if}
  {#if seen !== undefined}
    <EditorViews {seen} {switchable} {onlook} />
  {/if}
</div>
