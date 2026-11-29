<!-- The hero's 3D layer (ADR 20 Loading): the studio stand-in until the scene fades in over it. -->
<script lang="ts">
  import type { SceneLayout } from "../live/dashboard.ts";
  import Scene3d from "../live/Scene3d.svelte";
  import type { SceneLoad } from "./scene-load.svelte.ts";
  import SceneStandIn from "./SceneStandIn.svelte";

  let {
    layout,
    load,
    locked,
  }: {
    layout: SceneLayout;
    /** The camera stays put (ADR 35). */
    locked: boolean;
    load: SceneLoad;
  } = $props();
</script>

{#if load.under === "standin"}
  <SceneStandIn slow={load.slow && load.stage === "loading"} />
{/if}
{#if load.mounted}
  <div class="absolute inset-0">
    <Scene3d
      {layout}
      {locked}
      onready={() => {
        load.ready();
      }}
      onerror={(reason) => {
        load.fail(reason);
      }}
    />
  </div>
{/if}
