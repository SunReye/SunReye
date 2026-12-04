<script lang="ts">
  // The glue crate's release build, which the SPA build makes first (ADR 2).
  import type { LiveLines, Reader, SceneFailure, Weather } from "@sunreye/builder";
  import type { FlowLine } from "@sunreye/scene";
  import { fetchWasm } from "@sunreye/builder/canvas";
  import type { SceneLayout } from "./dashboard.ts";
  import type { Live3d } from "./labels.ts";
  import { LiveSky, type SkyCore } from "./sky.svelte.ts";

  let {
    core,
    layout,
    plant,
    locked,
    connected,
    body,
    bake,
    bodyBake,
    flows,
    facts,
    halted = false,
    weather,
    top,
    onselect,
    onready,
    onerror,
  }: {
    core: SkyCore;
    layout: SceneLayout;
    /** The plant's devices by id, as they are read; none where they cannot be. The scene waits for
     * them, so that an equipment object of a device the plant lacks never shows. */
    plant: Promise<ReadonlySet<number> | undefined>;
    locked: boolean;
    /** The loadpoints reporting a connected vehicle. */
    connected: readonly number[];
    /** Reads an uploaded car body. */
    body: Reader;
    /** Reads the scene's occlusion bake by its key (ADR 35). */
    bake?: Reader | undefined;
    /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
    bodyBake?: Reader | undefined;
    /** Each flow line's live state, by what it runs from. */
    flows: (lines: readonly FlowLine[]) => LiveLines;
    /** The live values the tints and the chips are made from. */
    facts: Omit<Live3d, "objects">;
    /** Live stream is stalled or lost: tints step instead of easing (ADR 21). */
    halted?: boolean;
    /** Current weather read by the dashboard, if already available; falls back to `LiveSky`. */
    weather?: Weather | undefined;
    /** Pixels at the top the chips leave free: the hero's headline. */
    top: number;
    /** Opens a chip's detail sheet. */
    onselect: (id: string) => void;
    /** The first frame is on screen and the scene has started to fade in. */
    onready: () => void;
    onerror: (reason: SceneFailure) => void;
  } = $props();

  /** Tracks current time (every 15 min), plant location (admin) and stored weather (ADR 23, 35). */
  const sky = new LiveSky(() => core);

  /** three.js and the engine: loaded once mounted. Null when either failed, which the hero is
   * told. */
  async function load() {
    try {
      const [{ default: LiveScene }, wasm, devices] = await Promise.all([
        import("./LiveScene.svelte"),
        fetchWasm(),
        plant,
      ]);

      return { LiveScene, wasm, devices };
    } catch {
      onerror("failed");

      return null;
    }
  }
</script>

<!-- Fills the hero, which sizes it; the hero shows what is underneath until the scene fades in. -->
<div class="size-full">
  {#await load() then scene}
    {#if scene !== null}
      {@const { LiveScene, wasm, devices } = scene}
      <LiveScene
        {wasm}
        document={layout.document}
        plant={devices}
        {locked}
        {connected}
        {body}
        {bake}
        {bodyBake}
        {flows}
        {facts}
        {halted}
        place={sky.place}
        now={sky.now}
        weather={weather ?? sky.weather}
        {top}
        {onselect}
        {onready}
        {onerror}
      />
    {/if}
  {/await}
</div>
