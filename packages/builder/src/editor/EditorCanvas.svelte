<!--
  One canvas of the editor (ADR 32, #927): what the controller draws on it, its labels (#942), what
  a press on it shows, and the click that places the house on the aerial image (ADR 33). Where the
  host shows both cameras, each canvas's view bar stands at its top right; else in the zones
  (ADR 35 *Zones*).
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import PerfOverlay from "../scene/PerfOverlay.svelte";
  import type { Action, View } from "./editor.ts";
  import EditorLabels from "./EditorLabels.svelte";
  import EditorOverlays from "./EditorOverlays.svelte";
  import EditorViewBar from "./EditorViewBar.svelte";
  import { groundAt } from "./here.ts";
  import type { Underlay } from "./underlay.svelte.ts";
  import type { Asked } from "./views.ts";

  let {
    name,
    view,
    pressed,
    switchable,
    onact,
    ontype,
    onescape,
    aerial,
    placing = $bindable(),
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
    /** Values typed into the value box, one for each field. */
    ontype: (values: readonly number[]) => void;
    /** Esc from a field of the value box. */
    onescape: () => void;
    /** The aerial image, where the host lends one. */
    aerial?: Underlay | undefined;
    /** The next click is "My house is here": the ground it lands on. */
    placing: boolean;
    onlook: (asked: Asked) => void;
  } = $props();

  const seen = $derived(view?.cameras[name]);
  const labelled = $derived(view?.labels[name]);

  /** The place a click lands on the ground, told to the host; the press is not the editor's. */
  function placer(frame: HTMLElement) {
    const canvas = frame.querySelector("canvas");
    const here = aerial?.onhere;

    if (!placing || aerial?.shown !== true || canvas === null || here === undefined) return;

    if (seen === undefined) return;

    const place = (event: MouseEvent) => {
      const { left, top, width, height } = canvas.getBoundingClientRect();

      const at = groundAt(seen.camera, { width, height }, [
        event.clientX - left,
        event.clientY - top,
      ]);

      if (at === undefined) return;

      event.stopPropagation();

      placing = false;

      here({ x: at[0], z: at[1] });
    };

    frame.addEventListener("click", place, { capture: true });

    return () => {
      frame.removeEventListener("click", place, { capture: true });
    };
  }
</script>

<div class="relative min-h-0 min-w-0" {@attach placer}>
  <canvas class="block size-full touch-none" data-camera={name} aria-label={m.editor_canvas()}
  ></canvas>
  <PerfOverlay />
  {#if labelled !== undefined}
    <EditorLabels {labelled} />
  {/if}
  {#if view !== undefined && pressed}
    <EditorOverlays {view} {onact} {ontype} {onescape} />
  {/if}
  {#if seen !== undefined && !switchable}
    <div class="absolute top-3 right-3">
      <EditorViewBar {seen} {switchable} {aerial} {onlook} />
    </div>
  {/if}
</div>
