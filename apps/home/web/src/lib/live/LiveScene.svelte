<!--
  The dashboard's 3D scene (ADR 35 Live dashboard, #931): the saved house, shown and never edited.
  A car parks on each car place whose loadpoint reports a connected vehicle (#951), an equipment
  object stands where its device is the plant's (#982), the flow lines move with the live power as
  `flows` reads it (#985), each string is tinted by its share of its own peak and the chips hang
  over it in rows, all from the live values alone (#1004). The sun and the weather are not drawn.
-->
<script lang="ts">
  import {
    SceneView,
    type LiveLines,
    type Pixel,
    type SceneFailure,
    type SceneObjects,
    type Vec3,
  } from "@sunreye/builder";
  import type { FlowLine } from "@sunreye/scene";
  import { motion } from "@sunreye/builder/motion";
  import { m } from "../paraglide/messages.js";
  import { arrange, Steady, type Box, type Frame, type Label } from "./chips.ts";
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
    body?: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined;
    /** Reads the scene's occlusion bake by its key (ADR 35). */
    bake?: ((key: string) => Promise<ArrayBuffer | undefined>) | undefined;
    /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
    bodyBake?: ((id: string) => Promise<ArrayBuffer | undefined>) | undefined;
    /** Each flow line's live state, by what it runs from. */
    flows?: ((lines: readonly FlowLine[]) => LiveLines) | undefined;
    /** The live values the tints and the chips are made from. */
    facts?: Omit<Live3d, "objects"> | undefined;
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

  /** A chip's size until it is on screen. */
  const GUESS = { w: 90, h: 28 };

  /** Each chip's measured size, by key. */
  let sizes = $state<Record<string, { w: number; h: number }>>({});

  function measured(
    key: string,
    size: { w?: number | null | undefined; h?: number | null | undefined },
  ): void {
    const { w, h } = sizes[key] ?? GUESS;

    sizes[key] = { w: size.w ?? w, h: size.h ?? h };
  }

  /** Strings stack above the house; the rest below it, inverter and battery nearest. */
  function row({ kind }: Chip): Pick<Label, "lane" | "group"> {
    if (kind === "string") return { lane: "above", group: 0 };

    return { lane: "below", group: kind === "inverter" || kind === "battery" ? 0 : 1 };
  }

  /** Pixels the camera may shift a chip's anchor, or the house, before the chips follow. */
  const BAND = 16;

  const steady = new Steady(BAND);

  /** The canvas size the steady values were taken at. */
  let taken = "";

  /** The house on the canvas: the box round it; the canvas's middle while none of it is in view. */
  function houseBox(): Frame["house"] {
    const points = (found?.house ?? []).flatMap((corner) => {
      const on = project?.(corner);

      return on === undefined ? [] : [on];
    });

    const across = points.map(([x]) => x);
    const down = points.map(([, y]) => y);
    const none = points.length === 0;

    return {
      left: steady.follow("house.left", none ? width / 2 : Math.min(...across)),
      right: steady.follow("house.right", none ? width / 2 : Math.max(...across)),
      top: steady.follow("house.top", none ? height / 2 : Math.min(...down)),
      bottom: steady.follow("house.bottom", none ? height / 2 : Math.max(...down)),
    };
  }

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

  /** The chips in view, in rows round the house. */
  const chips = $derived.by(() => {
    const projecting = project;

    if (projecting === undefined || live === undefined) return [];

    // A new canvas size moves everything: the chips start from where it puts them.
    if (taken !== `${width}:${height}`) {
      steady.clear();
      taken = `${width}:${height}`;
    }

    const shown = live.chips.flatMap((chip) => {
      const anchor = chip.leader === null ? null : (projecting(chip.leader) ?? null);

      // Its object lies behind the camera.
      return chip.leader !== null && anchor === null ? [] : [{ chip, anchor }];
    });

    const boxes = arrange(
      shown.map(({ chip, anchor }) => ({
        key: chip.key,
        ...(sizes[chip.key] ?? GUESS),
        ...row(chip),
        x: anchor === null ? null : steady.follow(chip.key, anchor[0]),
      })),
      { width, height, top, house: houseBox() },
    );

    return shown.flatMap(({ chip, anchor }, i) => {
      const box = boxes[i];

      return box === undefined
        ? []
        : [{ chip, anchor, box, tip: anchor === null ? null : tip(box, anchor) }];
    });
  });
</script>

<!-- Hidden and inert until the first frame is drawn; then it fades in. -->
<figure
  aria-label={m.live_scene()}
  class={[ready && "shown", motion.still && "instant"]}
  inert={!ready}
  bind:clientWidth={width}
  bind:clientHeight={height}
>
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
  <!-- Chips are HTML over the canvas: readable through walls, and no redraw for new text. -->
  <svg class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
    {#each chips as { chip, anchor, tip } (chip.key)}
      {#if anchor !== null && tip !== null}
        <line
          x1={anchor[0]}
          y1={anchor[1]}
          x2={tip[0]}
          y2={tip[1]}
          class="stroke-foreground/35"
          stroke-width="1"
        />
        <circle
          cx={anchor[0]}
          cy={anchor[1]}
          r="3"
          class="fill-background stroke-foreground/60"
          stroke-width="1.25"
        />
      {/if}
    {/each}
  </svg>
  {#each chips as { chip, box } (chip.key)}
    <div
      class="pointer-events-none absolute top-0 left-0"
      style:transform="translate({box.x}px, {box.y}px) translate(-50%, -50%)"
      bind:offsetWidth={null, (w) => measured(chip.key, { w })}
      bind:offsetHeight={null, (h) => measured(chip.key, { h })}
    >
      <span class="pointer-events-auto">
        <LabelChip {chip} onselect={(id) => onselect?.(id)} />
      </span>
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
</style>
