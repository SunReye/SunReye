<!--
  The editor (ADRs 31, 32, #908): one canvas of the controller, or the Plan and the 3D camera side
  by side, each a canvas of the one controller, with its modes, its views and Save over them. Each
  canvas draws the meshes the engine answers; every press and key goes to the controller, and
  everything shown is its view state.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { BUILDER_SIZE } from "../builder/size.ts";
  import { m } from "../paraglide/messages.js";
  import type { Action, Editor, Look, Opening, View } from "./editor.ts";
  import EditorBar from "./EditorBar.svelte";
  import EditorMenu from "./EditorMenu.svelte";
  import EditorViews from "./EditorViews.svelte";
  import { mounted } from "./canvases.ts";

  let {
    wasm,
    store,
    filters,
    document: stored,
    refusal,
    cameras = "one",
  }: {
    /** The engine's WASM artifact, instantiated (`fetchWasm`). */
    wasm: WebAssembly.Exports;
    store: Opening["store"];
    /** The host's filters (ADR 31): the first is in force at the start. */
    filters: Opening["filters"];
    /** The stored document the scene opens on; none for an empty scene. */
    document?: string | undefined;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
    /** One canvas switched between the cameras, or the Plan and the 3D camera side by side. */
    cameras?: "one" | "both";
  } = $props();

  /** The fixed zones along a canvas's sides (ADR 35 *Zones*): the bars across its top. */
  const ZONES = { top: 64, right: 0, bottom: 0, left: 0 } as const;

  /** The canvases each layout shows, by name, and the camera each opens on. */
  const LAYOUTS = {
    one: { main: "3d" },
    both: { plan: "plan", model: "3d" },
  } as const satisfies Record<string, Record<string, Look>>;

  const canvases = $derived(Object.keys(LAYOUTS[cameras]));

  /** The controller, once its canvases are there, and the view state it last published. */
  let editor: Editor | undefined;
  let view = $state.raw<View>();

  /** The canvas last pressed: the menu and the box show over it. */
  let pressed = $state<string>();

  /**
   * The editor on the canvases in `frame`. What it opens on is read once: a host that renders
   * again must not open the scene anew over unsaved edits.
   */
  function mount(frame: HTMLElement) {
    const opening = untrack(() => ({ wasm, store, filters, stored, cameras }));

    const { editor: made, stop } = mounted([...frame.querySelectorAll("canvas")], {
      wasm: opening.wasm,
      store: opening.store,
      filters: opening.filters,
      canvases: LAYOUTS[opening.cameras],
      kept: `sunreye.editor.views.${opening.cameras}`,
      zones: ZONES,
      pressed: (name) => {
        pressed = name;
      },
      ...(opening.stored !== undefined && { document: opening.stored }),
    });

    const unsubscribe = made.subscribe((next) => {
      view = next;
    });

    editor = made;
    view = made.view;

    return () => {
      unsubscribe();
      stop();
    };
  }

  function act(action: Action) {
    editor?.act(action);
  }

  /** Whether a key is typed into a field: Backspace and Delete there edit the field. */
  function inField({ target }: KeyboardEvent): boolean {
    return (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    );
  }

  /** A key for the editor, unless it is typed into a field. */
  function typed(event: KeyboardEvent) {
    if (inField(event)) return;

    const taken = editor?.key({
      key: event.key,
      modifiers: {
        shift: event.shiftKey,
        ctrl: event.ctrlKey,
        alt: event.altKey,
        meta: event.metaKey,
      },
    });

    if (taken === true) event.preventDefault();
  }

  /** A key let go; leaving the window lets go of Space too. */
  function released(key: string) {
    editor?.keyUp({ key, modifiers: { shift: false, ctrl: false, alt: false, meta: false } });
  }
</script>

<svelte:window
  onkeydown={typed}
  onkeyup={(event) => {
    released(event.key);
  }}
  onblur={() => {
    released(" ");
  }}
/>

<div class={["relative grid", cameras === "both" && "grid-cols-2", BUILDER_SIZE]} {@attach mount}>
  {#each canvases as name (name)}
    <div class="relative min-h-0 min-w-0">
      <canvas class="block size-full touch-none" data-camera={name} aria-label={m.editor_canvas()}
      ></canvas>
      {#if view !== undefined}
        {@const seen = view.cameras[name]}
        {#if (pressed ?? canvases[0]) === name}
          {#if view.box !== undefined}
            {@const { from, to } = view.box}
            <div
              class="pointer-events-none absolute border border-primary bg-primary/10"
              style:left="{Math.min(from[0], to[0])}px"
              style:top="{Math.min(from[1], to[1])}px"
              style:width="{Math.abs(to[0] - from[0])}px"
              style:height="{Math.abs(to[1] - from[1])}px"
            ></div>
          {/if}
          {#if view.menu !== undefined}
            <EditorMenu menu={view.menu} onact={act} />
          {/if}
        {/if}
        {#if seen !== undefined}
          <EditorViews
            {seen}
            switchable={cameras === "one"}
            onlook={(asked) => {
              editor?.look(asked, name);
            }}
          />
        {/if}
      {/if}
    </div>
  {/each}
  {#if view !== undefined}
    <EditorBar {view} {refusal} onact={act} />
  {/if}
</div>
