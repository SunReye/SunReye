<!--
  The dashboard's 3D scene (ADR 35 Live dashboard, #931): the saved house, shown and never edited.
  Its live values (string glow, chips, cars, the sun and the weather) return with #910 and #911.
-->
<script lang="ts">
  import { SceneView, type SceneFailure } from "@sunreye/builder";
  import { motion } from "@sunreye/builder/motion";
  import { m } from "../paraglide/messages.js";

  let {
    wasm,
    document: stored,
    locked = false,
    onready,
    onerror,
  }: {
    /** The engine's WASM artifact, instantiated. */
    wasm: WebAssembly.Exports;
    /** The layout's stored document. */
    document: string;
    /** The camera stays put and a finger on the scene scrolls the page (ADR 35). */
    locked?: boolean;
    /** The first frame is on screen and the scene has started to fade in. */
    onready?: (() => void) | undefined;
    /** The scene could not be drawn. */
    onerror?: ((reason: SceneFailure) => void) | undefined;
  } = $props();

  /** The first frame is drawn: the scene shows. */
  let ready = $state(false);
</script>

<!-- Hidden and inert until the first frame is drawn; then it fades in. -->
<figure
  aria-label={m.live_scene()}
  class={[ready && "shown", motion.still && "instant"]}
  inert={!ready}
>
  <SceneView
    {wasm}
    document={stored}
    kept="sunreye.dashboard.view"
    {locked}
    onready={() => {
      ready = true;
      onready?.();
    }}
    {onerror}
  />
</figure>

<style>
  figure {
    position: relative;
    margin: 0;
    height: 100%;
    overflow: hidden;
    /* Opacity only (ADR 21): an entrance, eased out. */
    opacity: 0;
    transition: opacity var(--motion-enter) var(--motion-ease);
  }
  figure.shown {
    opacity: 1;
  }
  figure.instant {
    transition: none;
  }
</style>
