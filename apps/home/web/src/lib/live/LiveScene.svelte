<!--
  The dashboard's 3D scene (ADR 35 Live dashboard, #931): the saved house, shown and never edited.
  A car parks on each car place whose loadpoint reports a connected vehicle (#951), an equipment
  object stands where its device is the plant's (#982), the flow lines move with the live power as
  `flows` reads it (#985), each string is tinted by its share of its own peak with 400 ms easing
  and the chips hang over it in rows, all from the live values alone (#1004). The studio lights
  from the plant's real sun and current weather (ADR 23), easing smoothly across updates.
-->
<script lang="ts">
  import {
    SceneView,
    type LiveLines,
    type Pixel,
    type Place,
    type Reader,
    type SceneFailure,
    type SceneObjects,
    type Vec3,
    type Weather,
  } from "@sunreye/builder";
  import type { FlowLine } from "@sunreye/scene";
  import { motion } from "@sunreye/builder/motion";
  import { m } from "../paraglide/messages.js";
  import { arrange, CHIP_EDGE, type Box, type Size } from "./chips.ts";
  import LabelChip from "./LabelChip.svelte";
  import { liveScene, type Chip, type Live3d } from "./labels.ts";

  let {
    wasm,
    document: stored,
    plant,
    locked = false,
    connected = [],
    body,
    bake,
    bodyBake,
    flows,
    facts,
    halted = false,
    place,
    now,
    weather,
    top = 0,
    onselect,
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
    body?: Reader | undefined;
    /** Reads the scene's occlusion bake by its key (ADR 35). */
    bake?: Reader | undefined;
    /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
    bodyBake?: Reader | undefined;
    /** Each flow line's live state, by what it runs from. */
    flows?: ((lines: readonly FlowLine[]) => LiveLines) | undefined;
    /** The live values the tints and the chips are made from. */
    facts?: Omit<Live3d, "objects"> | undefined;
    /** The live stream has stalled or is lost: tints step to each tick (ADR 21). */
    halted?: boolean;
    /** The plant's coordinates, for real sun position; none keeps the fixed afternoon sun. */
    place?: Place | undefined;
    /** Current time in ms since 1970, for the sun's position. */
    now?: number | undefined;
    /** Current weather at the plant (ADR 23); none keeps a clear, dry sky. */
    weather?: Weather | undefined;
    /** Pixels at the top the chips leave free: the hero's headline. */
    top?: number;
    /** Opens a chip's detail sheet. */
    onselect?: ((id: string) => void) | undefined;
    /** The first frame is on screen and the scene has started to fade in. */
    onready?: (() => void) | undefined;
    /** The scene could not be drawn. */
    onerror?: ((reason: SceneFailure) => void) | undefined;
  } = $props();

  /** The first frame is drawn: the scene shows. */
  let ready = $state(false);

  /** The scene's objects, and where a point of it lands on the canvas as the camera stands. */
  let found = $state.raw<SceneObjects>();
  let project = $state.raw<(at: Vec3) => Pixel | undefined>();

  const live = $derived(
    facts === undefined ? undefined : liveScene({ ...facts, objects: found?.objects ?? [] }),
  );

  let width = $state(0);
  let height = $state(0);

  /** Pixels from a chip's end to where a leader line may meet its edge. */
  const INSET = 10;

  /** Where a leader from `anchor` meets the chip: on the edge facing it, as near as it gets. */
  function tip(box: Box, [x, y]: Pixel): Pixel {
    const reach = Math.max(box.w / 2 - INSET, 0);

    return [
      Math.max(box.x - reach, Math.min(box.x + reach, x)),
      box.y + (y > box.y ? box.h / 2 : -box.h / 2),
    ];
  }

  let stringSizes = $state<Record<string, Size | undefined>>({});

  function measureString(chip: Chip, rect: DOMRectReadOnly | null | undefined): void {
    if (chip.kind !== "string" || rect === undefined || rect === null) return;

    const { width: w, height: h } = rect;

    stringSizes[chip.key] = { w, h };
  }

  const boxes = $derived(
    arrange(
      (live?.chips ?? []).map(({ kind, key }) => ({ kind, size: stringSizes[key] })),
      { width, height, top },
    ),
  );

  const chips = $derived.by(() => {
    const projecting = project;

    if (!ready || projecting === undefined || live === undefined) return [];

    return live.chips.map((chip, i) => {
      const box = boxes[i]!;
      const string = chip.kind === "string";
      const measured = !string || stringSizes[chip.key] !== undefined;
      const anchor = chip.leader === null ? undefined : projecting(chip.leader);

      const leader =
        !measured || anchor === undefined ? undefined : { anchor, tip: tip(box, anchor) };

      const classes = [string && "string-chip", !measured && "invisible"];

      return { chip, box, leader, classes };
    });
  });
</script>

<!-- Hidden and inert until the first frame is drawn; then it fades in. -->
<figure
  aria-label={m.live_scene()}
  class={["bg-background", ready && "shown", motion.still && "instant"]}
  style:--chip-edge="{CHIP_EDGE}px"
  inert={!ready}
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <div class="stage size-full">
    <SceneView
      {wasm}
      document={stored}
      {plant}
      kept="sunreye.dashboard.view"
      {locked}
      {connected}
      {body}
      {bake}
      {bodyBake}
      {flows}
      shares={live?.shares}
      {halted}
      {place}
      {now}
      {weather}
      onobjects={(next) => {
        found = next;
      }}
      onproject={(next) => {
        project = next;
      }}
      onready={() => {
        ready = true;
        onready?.();
      }}
      {onerror}
    />
  </div>
  <!-- Chips are HTML over the canvas: readable through walls, and no redraw for new text. -->
  <svg class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
    {#each chips as { chip, leader } (chip.key)}
      {#if leader !== undefined}
        <line
          x1={leader.anchor[0]}
          y1={leader.anchor[1]}
          x2={leader.tip[0]}
          y2={leader.tip[1]}
          class="stroke-foreground/35"
          stroke-width="1"
        />
        <circle
          cx={leader.anchor[0]}
          cy={leader.anchor[1]}
          r="3"
          class="fill-background stroke-foreground/60"
          stroke-width="1.25"
        />
      {/if}
    {/each}
  </svg>
  {#each chips as { chip, box, classes } (chip.key)}
    <div
      class={["chip pointer-events-none absolute top-0 left-0 flex", classes]}
      style:--chip-width="{box.w}px"
      style:--chip-height="{box.h}px"
      style:transform="translate({box.x}px, {box.y}px) translate(-50%, -50%)"
      bind:contentRect={null, (rect) => measureString(chip, rect)}
    >
      <LabelChip {chip} onselect={(id) => onselect?.(id)} />
    </div>
  {/each}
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
  .chip {
    width: var(--chip-width);
    height: var(--chip-height);
  }
  .string-chip {
    width: max-content;
    max-width: calc(100% - 2 * var(--chip-edge));
    height: auto;
  }
</style>
