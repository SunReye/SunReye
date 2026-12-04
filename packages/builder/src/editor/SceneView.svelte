<!--
  A stored scene, shown and never edited (#931): the engine's document drawn by the editor's
  renderer in the studio, under the camera effects the editor leaves off. A drag turns the camera
  unless the host locks it; the view is kept per browser. Once the building is on screen, a car
  parks on each car place whose loadpoint is connected (#951), and the flow lines move as the
  host's `flows` reads them from the live power (#985). An equipment object whose device the
  host's `plant` lacks is not drawn (#982).
-->
<script lang="ts">
  import type { FlowLine, Id } from "@sunreye/scene";
  import { untrack } from "svelte";
  import { motion } from "../motion/tier.svelte.ts";
  import { m } from "../paraglide/messages.js";
  import PerfOverlay from "../scene/PerfOverlay.svelte";
  import type { Pixel, Vec3 } from "./camera.ts";
  import type { LiveLines } from "./flow-draw.ts";
  import type { Reader } from "./reader.ts";
  import type { SceneObjects } from "./scene-objects.ts";
  import { viewed, type Place, type SceneFailure, type Viewing, type Weather } from "./viewing.ts";

  let {
    wasm,
    document: stored,
    label,
    kept,
    plant,
    locked = false,
    connected = [],
    body,
    bake,
    bodyBake,
    flows,
    shares,
    halted = false,
    place,
    now,
    weather,
    onobjects,
    onproject,
    onready,
    onerror,
  }: {
    /** The engine's WASM artifact, instantiated (`fetchWasm`). */
    wasm: WebAssembly.Exports;
    /** The stored document: read once, as the canvas is made. */
    document: string;
    /** The canvas's accessible name; the package's own words for it where none is given. */
    label?: string;
    /** Where the browser keeps the view. */
    kept: string;
    /** The plant's devices by id, read once as the canvas is made: an equipment object of another
     * is not drawn. None knows every device. */
    plant?: ReadonlySet<number> | undefined;
    /** The camera stays put and a finger on the canvas scrolls the page. */
    locked?: boolean;
    /** The loadpoint devices that report a connected vehicle. */
    connected?: readonly number[];
    /** Reads an uploaded car body. */
    body?: Reader | undefined;
    /** Reads the scene's occlusion bake by its key, read once as the canvas is made; none draws
     * live occlusion (ADR 35). */
    bake?: Reader | undefined;
    /** Reads an uploaded car body's own occlusion bake by its id (ADR 35 *Cars*). */
    bodyBake?: Reader | undefined;
    /** Each flow line's live state, by what it runs from; none leaves them resting. */
    flows?: ((lines: readonly FlowLine[]) => LiveLines) | undefined;
    /** Each string's share of its peak, 0 to 1, lighting its modules; none, or a string left
     * out, leaves them dark. */
    shares?: ReadonlyMap<Id, number | null> | undefined;
    /** Live stream is stalled or lost: tints step instead of easing (ADR 21). */
    halted?: boolean;
    /** The plant's coordinates, for the sun's position; none keeps the fixed afternoon sun. */
    place?: Place | undefined;
    /** Current time in ms since 1970, for the sun's position. */
    now?: number | undefined;
    /** Current instant's weather (ADR 23); none keeps a clear, dry sky. */
    weather?: Weather | undefined;
    /** The scene's strings, equipment objects and car places, once it is made: where their
     * labels hang. */
    onobjects?: ((found: SceneObjects) => void) | undefined;
    /** Where a point of the scene lands on the canvas: told once the scene is made and again
     * each time the camera moves. */
    onproject?: ((project: (at: Vec3) => Pixel | undefined) => void) | undefined;
    /** The first frame is drawn. */
    onready?: (() => void) | undefined;
    onerror?: ((reason: SceneFailure) => void) | undefined;
  } = $props();

  let viewing = $state.raw<Viewing>();

  /** The scene's flow lines: the document is read once, so they stand. */
  let lines = $state.raw<readonly FlowLine[]>([]);

  /** The first frame is drawn: the cars may park. */
  let drawn = $state(false);

  function mount(canvas: HTMLCanvasElement) {
    const made = untrack(() =>
      viewed(canvas, { wasm, document: stored, kept, plant, bake, bodyBake }),
    );

    if (made === "webgl2" || made === "failed") {
      untrack(() => onerror?.(made));

      return;
    }

    viewing = made;
    lines = made.lines();
    untrack(() => onobjects?.(made.objects()));

    const project = () => {
      untrack(() => onproject?.((at) => made.pixel(at)));
    };

    const unfollow = made.follow(project);

    project();

    // The renderer draws on the frame after it is told its size: the one after that follows it.
    let asked = requestAnimationFrame(() => {
      asked = requestAnimationFrame(() => {
        drawn = true;
        onready?.();
      });
    });

    return () => {
      cancelAnimationFrame(asked);
      unfollow();
      made.stop();
      viewing = undefined;
    };
  }

  $effect(() => {
    viewing?.lock(locked);
  });

  $effect(() => {
    if (flows === undefined || viewing === undefined) return;

    const { states, still } = flows(lines);

    viewing.flow(states, still || motion.still);
  });

  $effect(() => {
    viewing?.glow(shares ?? new Map(), untrack(() => !drawn) || halted || motion.still);
  });

  /** Highest measured string share of peak, for snow-covered module detection (ADR 23). */
  const peakShare = $derived.by(() => {
    const read = [...(shares?.values() ?? [])].filter((value): value is number => value !== null);

    return read.length === 0 ? null : Math.max(...read);
  });

  $effect(() => {
    if (viewing === undefined || (place === undefined && weather === undefined)) return;

    viewing.sky({
      place,
      now,
      weather,
      share: peakShare,
      instant: untrack(() => !drawn) || motion.still,
    });
  });

  // After the building, so that the car loads on its own and fades in over it (ADR 35 Loading).
  $effect(() => {
    if (drawn) viewing?.park(new Set(connected), body);
  });
</script>

<div class="relative size-full">
  <canvas
    class="block size-full"
    style:touch-action={locked ? "pan-y" : "none"}
    aria-label={label ?? m.builder_scene()}
    {@attach mount}
  ></canvas>
  <PerfOverlay />
</div>
