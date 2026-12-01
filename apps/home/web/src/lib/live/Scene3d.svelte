<script lang="ts">
  // The glue crate's release build, which the SPA build makes first (ADR 2).
  import type { LiveLines, SceneFailure } from "@sunreye/builder";
  import type { FlowLine } from "@sunreye/scene";
  import { fetchWasm } from "@sunreye/builder/canvas";
  import type { SceneLayout } from "./dashboard.ts";

  let {
    layout,
    locked,
    connected,
    body,
    flows,
    onready,
    onerror,
  }: {
    layout: SceneLayout;
    locked: boolean;
    /** The loadpoints reporting a connected vehicle. */
    connected: readonly number[];
    /** Reads an uploaded car body. */
    body: (id: string) => Promise<ArrayBuffer | undefined>;
    /** Each flow line's live state, by what it runs from. */
    flows: (lines: readonly FlowLine[]) => LiveLines;
    /** The first frame is on screen and the scene has started to fade in. */
    onready: () => void;
    onerror: (reason: SceneFailure) => void;
  } = $props();

  /** three.js and the engine: loaded once mounted. Null when either failed, which the hero is
   * told. */
  async function load() {
    try {
      const [{ default: LiveScene }, wasm] = await Promise.all([
        import("./LiveScene.svelte"),
        fetchWasm(),
      ]);

      return { LiveScene, wasm };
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
      {@const { LiveScene, wasm } = scene}
      <LiveScene
        {wasm}
        document={layout.document}
        {locked}
        {connected}
        {body}
        {flows}
        {onready}
        {onerror}
      />
    {/if}
  {/await}
</div>
