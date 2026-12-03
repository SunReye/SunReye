<!--
  A canvas's view bar (ADR 32 *A compass*, ADR 35 *The view bar*, #927, #1020, #1040): one canvas
  chip, its groups divided by rules: the compass; the 3D/2D switch and the views' button, whose
  menu, closed until asked for, holds the 3D camera's presets; the aerial image's toggle and opacity
  where the host lends one; the sun and the weather (#1021, #1022). In the roof view Back takes the
  views' place. The switch is left out where the host shows both cameras.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import EditorAerialViews from "./EditorAerialViews.svelte";
  import EditorBack from "./EditorBack.svelte";
  import EditorChipBar from "./EditorChipBar.svelte";
  import EditorCompass from "./EditorCompass.svelte";
  import EditorPresets from "./EditorPresets.svelte";
  import type { Underlay } from "./underlay.svelte.ts";
  import type { Asked, Seen } from "./views.ts";

  let {
    seen,
    switchable,
    aerial,
    onlook,
    sun,
  }: {
    /** What the canvas shows. */
    seen: Seen;
    /** Whether the canvas switches between its cameras: not where the host shows both. */
    switchable: boolean;
    /** The aerial image, where the host lends one: its group follows the views'. */
    aerial?: Underlay | undefined;
    onlook: (asked: Asked) => void;
    /** The sun and the weather, where the host's view has them: last in the bar. */
    sun?: Snippet | undefined;
  } = $props();

  const roofed = $derived(seen.kind === "roof");

  /** The groups present, in order. */
  const groups = $derived(
    [
      compass,
      roofed ? back : seen.kind === "3d" || switchable ? cameras : undefined,
      aerial !== undefined && !roofed ? underlay : undefined,
      sun,
    ].filter((group) => group !== undefined),
  );
</script>

{#snippet compass()}
  <EditorCompass {seen} {onlook} />
{/snippet}

{#snippet back()}
  <EditorBack
    onback={() => {
      onlook("back");
    }}
  />
{/snippet}

{#snippet cameras()}
  {#if switchable}
    <Segmented
      inset
      options={[
        ["3d", m.editor_camera_3d()],
        ["plan", m.editor_camera_plan()],
      ]}
      value={seen.kind === "plan" ? "plan" : "3d"}
      onchange={onlook}
      label={m.editor_cameras()}
    />
  {/if}
  {#if seen.kind === "3d"}
    <EditorPresets {onlook} />
  {/if}
{/snippet}

{#snippet underlay()}
  {#if aerial !== undefined}
    <EditorAerialViews {aerial} />
  {/if}
{/snippet}

<EditorChipBar label={m.editor_view_bar()} {groups} />
