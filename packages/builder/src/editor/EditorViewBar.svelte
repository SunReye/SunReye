<!--
  A canvas's view bar (ADR 32 *A compass*, ADR 35 *The view bar*, #927, #1020): the compass, whose
  needle shows where north lies as the camera turns and whose click flies the camera north up; the
  3D/2D switch; the aerial image's toggle where the host lends one; and the views' button, whose
  menu, closed until asked for, holds the 3D camera's presets. In the roof view Back takes the
  views' place. The switch is left out where the host shows both cameras.
-->
<script lang="ts">
  import Navigation2 from "@lucide/svelte/icons/navigation-2";
  import ImageIcon from "@lucide/svelte/icons/image";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { Button } from "@sunreye/ui/button";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import { needleOf } from "./compass.ts";
  import EditorPresets from "./EditorPresets.svelte";
  import type { Underlay } from "./underlay.svelte.ts";
  import type { Asked, Seen } from "./views.ts";

  let {
    seen,
    switchable,
    aerial,
    onlook,
  }: {
    /** What the canvas shows. */
    seen: Seen;
    /** Whether the canvas switches between its cameras: not where the host shows both. */
    switchable: boolean;
    /** The aerial image, where the host lends one: its toggle sits beside the views. */
    aerial?: Underlay | undefined;
    onlook: (asked: Asked) => void;
  } = $props();

  /** Where north lies on the screen, in whole degrees clockwise from up. */
  const needle = $derived(Math.round(needleOf(seen.camera)));
</script>

<div role="group" aria-label={m.editor_view_bar()} class="flex items-center gap-1.5">
  <Button
    variant="ghost"
    aria-label={m.editor_compass()}
    title={m.editor_compass()}
    class="canvas-chip size-11 rounded-full ring-1 ring-border/60 elevation-1"
    disabled={seen.kind === "roof"}
    onclick={() => {
      onlook("northUp");
    }}
  >
    <Navigation2 style="rotate: {needle}deg" />
  </Button>
  {#if seen.kind === "roof"}
    <Button
      variant="ghost"
      class="canvas-chip h-11 ring-1 ring-border/60 elevation-1"
      onclick={() => {
        onlook("back");
      }}
    >
      <ArrowLeft />
      {m.editor_view_back()}
    </Button>
  {/if}
  {#if switchable && seen.kind !== "roof"}
    <Segmented
      canvas
      options={[
        ["3d", m.editor_camera_3d()],
        ["plan", m.editor_camera_plan()],
      ]}
      value={seen.kind}
      onchange={onlook}
      label={m.editor_cameras()}
    />
  {/if}
  {#if aerial !== undefined && seen.kind !== "roof"}
    <Button
      variant="ghost"
      aria-label={m.editor_aerial()}
      aria-pressed={aerial.shown}
      class={["canvas-chip size-11 ring-1 ring-border/60 elevation-1", aerial.shown && "bg-accent"]}
      onclick={aerial.ontoggle}
    >
      <ImageIcon />
    </Button>
  {/if}
  {#if seen.kind === "3d"}
    <EditorPresets {onlook} />
  {/if}
</div>
