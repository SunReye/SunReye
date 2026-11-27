<!--
  The editor (ADRs 31, 32, #908): one canvas of the controller, its modes and Save over it. The
  canvas draws the meshes the engine answers; every press and key goes to the controller, and
  everything shown is its view state.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { openEngine } from "@sunreye/scene";
  import { BUILDER_SIZE } from "../builder/size.ts";
  import { m } from "../paraglide/messages.js";
  import { Editor, type Action, type Opening, type Store, type View } from "./editor.ts";
  import EditorBar from "./EditorBar.svelte";
  import EditorMenu from "./EditorMenu.svelte";
  import { changeOf, observed } from "./observed.ts";
  import { watchPointers } from "./pointers.ts";
  import { Renderer } from "./renderer.ts";

  let {
    wasm,
    store,
    filters,
    document: stored,
    refusal,
  }: {
    /** The engine's WASM artifact, instantiated (`fetchWasm`). */
    wasm: WebAssembly.Exports;
    store: Store;
    /** The host's filters (ADR 31): the first is in force at the start. */
    filters: Opening["filters"];
    /** The stored document the scene opens on; none for an empty scene. */
    document?: string | undefined;
    /** A refusal's code in the host's words (ADR 9). */
    refusal: (code: string) => string;
  } = $props();

  /** The controller, once its canvas is there, and the view state it last published. */
  let editor: Editor | undefined;
  let view = $state.raw<View>();

  /**
   * The editor on `canvas`: its renderer draws each answer of an engine of its own. What it opens
   * on is read once: a host that renders again must not open the scene anew over unsaved edits.
   */
  function mount(canvas: HTMLCanvasElement) {
    const renderer = new Renderer(canvas);
    const opening = untrack(() => ({ wasm, store, filters, stored }));

    const engine = observed(openEngine(opening.wasm), (call) => {
      const change = changeOf(call);

      if (change !== undefined) renderer.show(change);
    });

    const made = new Editor({
      engine,
      clock: { now: () => Date.now() },
      store: opening.store,
      filters: opening.filters,
      ...(opening.stored !== undefined && { document: opening.stored }),
    });

    const sized = new ResizeObserver(() => {
      const size = { width: canvas.clientWidth, height: canvas.clientHeight };

      made.canvas(size);
      renderer.resize(size, devicePixelRatio);
    });

    const unsubscribe = made.subscribe((next) => {
      view = next;
      renderer.look(next);
    });

    const unwatch = watchPointers(canvas, made);

    sized.observe(canvas);
    renderer.look(made.view);
    editor = made;
    view = made.view;

    return () => {
      sized.disconnect();
      unwatch();
      unsubscribe();
      renderer.dispose();
    };
  }

  function act(action: Action) {
    editor?.act(action);
  }

  /** A key for the editor, unless it is typed into a field. */
  function typed(event: KeyboardEvent) {
    const { target } = event;

    // Backspace and Delete in a field edit the field, not the scene.
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    )
      return;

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
</script>

<svelte:window onkeydown={typed} />

<div class={["relative", BUILDER_SIZE]}>
  <canvas class="block size-full touch-none" aria-label={m.editor_canvas()} {@attach mount}
  ></canvas>
  {#if view !== undefined}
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
    <EditorBar {view} {refusal} onact={act} />
  {/if}
</div>
