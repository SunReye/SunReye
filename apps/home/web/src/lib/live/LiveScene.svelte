<!--
  The dashboard's 3D scene (ADR 35 Live dashboard, #931): the saved house, shown and never edited.
  A car parks on each car place whose loadpoint reports a connected vehicle (#951), an equipment
  object stands where its device is the plant's (#982), and the flow lines move with the live
  power as `flows` reads it (#985); the other live values (string glow,
  chips, the sun and the weather) return with #910 and #911.
-->
<script lang="ts">
  import { SceneView, type LiveLines, type SceneFailure } from "@sunreye/builder";
  import type { FlowLine } from "@sunreye/scene";
  import { motion } from "@sunreye/builder/motion";
  import { m } from "../paraglide/messages.js";

  let {
    wasm,
    document: stored,
    plant,
    locked = false,
    connected = [],
    body,
    flows,
    onready,
    onerror,
  }: {
    /** The engine's WASM artifact, instantiated. */
    wasm: WebAssembly.Exports;
    /** The layout's stored document. */
    document: string;
    /** The plant's devices by id: an equipment object of another is not drawn. None knows all. */
    plant?: ReadonlySet<number> | undefined;
    /** The camera stays put and a finger on the scene scrolls the page (ADR 35). */
    locked?: boolean;
    /** The loadpoints reporting a connected vehicle: their places park a car. */
    connected?: readonly number[];
    /** Reads an uploaded car body. */
    body?: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined;
    /** Each flow line's live state, by what it runs from. */
    flows?: ((lines: readonly FlowLine[]) => LiveLines) | undefined;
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
    {plant}
    kept="sunreye.dashboard.view"
    {locked}
    {connected}
    {body}
    {flows}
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
