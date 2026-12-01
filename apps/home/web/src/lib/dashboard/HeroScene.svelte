<!--
  The hero's 3D layer (ADR 20 Loading): the studio stand-in until the scene fades in over it. The
  scene's flow lines move with the live power, drawn against the 2D flow's remembered peak (#985),
  and an equipment object or a line of a device the plant lacks is not drawn (#982).
-->
<script lang="ts">
  import type { FlowLine } from "@sunreye/scene";
  import type { Core, Live } from "../api/core.ts";
  import { plantCeiling } from "../flow/plant-ceiling.svelte.ts";
  import { stalled } from "../flow/reading.ts";
  import type { SceneLayout } from "../live/dashboard.ts";
  import { lineFlows, plantDevices, plantThroughput } from "../live/line-flows.ts";
  import Scene3d from "../live/Scene3d.svelte";
  import type { SceneLoad } from "./scene-load.svelte.ts";
  import SceneStandIn from "./SceneStandIn.svelte";

  let {
    core,
    live,
    layout,
    load,
    locked,
    connected,
    body,
  }: {
    core: Pick<Core, "devices">;
    /** Undefined until the stream first answers. */
    live: Live | undefined;
    layout: SceneLayout;
    /** The camera stays put (ADR 35). */
    locked: boolean;
    /** The loadpoints reporting a connected vehicle: their places park a car. */
    connected: readonly number[];
    /** Reads an uploaded car body. */
    body: (id: string) => Promise<ArrayBuffer | undefined>;
    load: SceneLoad;
  } = $props();

  /** The plant's devices, as they are read: an object or a line of any other's is hidden. */
  const reading = $derived(plantDevices(core));

  /** None until read, or where they cannot be. */
  let devices = $state.raw<ReadonlySet<number>>();

  $effect(() => {
    void reading.then((read) => (devices = read));
  });

  const values = $derived(live !== undefined && "devices" in live ? live.devices : {});

  // The 2D flow folds the same peak while it is mounted: the larger memory wins either way.
  $effect(() => {
    plantCeiling.observe(plantThroughput(values));
  });

  const flows = $derived((lines: readonly FlowLine[]) => ({
    states: lineFlows(lines, {
      values,
      devices,
      sceneStrings: layout.sceneStrings ?? {},
      ceiling: plantCeiling.watts,
    }),
    still: stalled(live),
  }));
</script>

{#if load.under === "standin"}
  <SceneStandIn slow={load.slow && load.stage === "loading"} />
{/if}
{#if load.mounted}
  <div class="absolute inset-0">
    <Scene3d
      {layout}
      plant={reading}
      {locked}
      {connected}
      {body}
      {flows}
      onready={() => {
        load.ready();
      }}
      onerror={(reason) => {
        load.fail(reason);
      }}
    />
  </div>
{/if}
