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
  import type { Reader, SceneLayout, Weather } from "../live/dashboard.ts";
  import { lineFlows, plantThroughput, sceneFacts } from "../live/line-flows.ts";
  import { plantDevices, supportOf } from "../live/plant-devices.ts";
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
    bake,
    bodyBake,
    weather,
    top,
    onselect,
  }: {
    core: Pick<Core, "capabilities" | "devices" | "location" | "history" | "forecasts">;
    /** Undefined until the stream first answers. */
    live: Live | undefined;
    layout: SceneLayout;
    /** The camera stays put (ADR 35). */
    locked: boolean;
    /** The loadpoints reporting a connected vehicle: their places park a car. */
    connected: readonly number[];
    /** Reads an uploaded car body. */
    body: Reader;
    /** Reads the scene's occlusion bake by its key (ADR 35). */
    bake?: Reader | undefined;
    /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
    bodyBake?: Reader | undefined;
    /** Current weather read by the dashboard, if already available. */
    weather?: Weather | undefined;
    load: SceneLoad;
    /** Pixels at the top the chips leave free: the hero's headline. */
    top: number;
    /** Opens a chip's detail sheet. */
    onselect: (id: string) => void;
  } = $props();

  /** The plant's devices, as they are read: the scene hides an object or a line of any other's. */
  const reading = $derived(plantDevices(core));

  const values = $derived(live !== undefined && "devices" in live ? live.devices : {});

  // The 2D flow folds the same peak while it is mounted: the larger memory wins either way.
  $effect(() => {
    plantCeiling.observe(plantThroughput(values));
  });

  /** By device id, its estimated series (ADR 17) and what its profile publishes. */
  const support = $derived(supportOf(core));

  const facts = $derived(sceneFacts(layout, live, support.current));

  const flows = $derived((lines: readonly FlowLine[]) => ({
    states: lineFlows(lines, {
      values,
      sceneStrings: layout.sceneStrings ?? {},
      ceiling: plantCeiling.watts,
    }),
    still: stalled(live),
  }));
</script>

{#if load.under === "standin" && !load.leaving}
  <SceneStandIn slow={load.slow && load.stage === "loading"} />
{/if}
{#if load.mounted}
  <div
    class={[
      "absolute inset-0",
      load.leaving &&
        "pointer-events-none opacity-0 transition-opacity duration-(--motion-base) ease-(--motion-ease)",
    ]}
    inert={load.leaving}
  >
    <Scene3d
      {core}
      {layout}
      plant={reading}
      {locked}
      {connected}
      {body}
      {bake}
      {bodyBake}
      {flows}
      {facts}
      halted={stalled(live)}
      {weather}
      {top}
      {onselect}
      onready={() => {
        load.ready();
      }}
      onerror={(reason) => {
        load.fail(reason);
      }}
    />
  </div>
{/if}
