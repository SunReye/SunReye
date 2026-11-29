<!--
  A stored scene, shown and never edited (#931): the engine's document drawn by the editor's
  renderer in the studio, under the camera effects the editor leaves off. A drag turns the camera
  unless the host locks it; the view is kept per browser. Once the building is on screen, a car
  parks on each car place whose loadpoint is connected (#951).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { m } from "../paraglide/messages.js";
  import PerfOverlay from "../scene/PerfOverlay.svelte";
  import { viewed, type BodyReader, type SceneFailure, type Viewing } from "./viewing.ts";

  let {
    wasm,
    document: stored,
    label,
    kept,
    locked = false,
    connected = [],
    body,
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
    /** The camera stays put and a finger on the canvas scrolls the page. */
    locked?: boolean;
    /** The loadpoint devices that report a connected vehicle. */
    connected?: readonly number[];
    /** Reads an uploaded car body. */
    body?: BodyReader | undefined;
    /** The first frame is drawn. */
    onready?: (() => void) | undefined;
    onerror?: ((reason: SceneFailure) => void) | undefined;
  } = $props();

  let viewing = $state.raw<Viewing>();

  /** The first frame is drawn: the cars may park. */
  let drawn = $state(false);

  function mount(canvas: HTMLCanvasElement) {
    const made = untrack(() => viewed(canvas, { wasm, document: stored, kept }));

    if (made === "webgl2" || made === "failed") {
      untrack(() => onerror?.(made));

      return;
    }

    viewing = made;

    // The renderer draws on the frame after it is told its size: the one after that follows it.
    let asked = requestAnimationFrame(() => {
      asked = requestAnimationFrame(() => {
        drawn = true;
        onready?.();
      });
    });

    return () => {
      cancelAnimationFrame(asked);
      made.stop();
      viewing = undefined;
    };
  }

  $effect(() => {
    viewing?.lock(locked);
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
