<!-- The inspector is a card beside the canvas or a docked drawer over its lower edge (ADR 35). -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Card from "@sunreye/ui/card";
  import * as Drawer from "@sunreye/ui/drawer";
  import { m } from "../paraglide/messages.js";
  import { motion } from "../motion/tier.svelte.ts";
  import type { Action, View } from "./editor.ts";
  import EditorGrip from "./EditorGrip.svelte";
  import EditorSave from "./EditorSave.svelte";
  import { PEEK } from "./layout.svelte.ts";

  let {
    sheeted,
    open,
    onopen,
    view,
    refusal,
    onact,
    onday,
    children,
  }: {
    /** A sheet over the canvas, not a column beside it. */
    sheeted: boolean;
    /** The sheet is pulled up. */
    open: boolean;
    onopen: (open: boolean) => void;
    /** What Save and its options, which stand in the peek, read and say. */
    view: View;
    refusal: (code: string) => string;
    onact: (action: Action) => void;
    onday: (day: string) => void;
    children: Snippet;
  } = $props();

  const PEEKING = `${PEEK}px`;
  const EXPANDED = 1;
  const POSITIONS = [PEEKING, EXPANDED];

  let dock: HTMLDivElement | null = $state(null);
  let dockHeight = $state(0);
  const snapPoint = $derived(open ? EXPANDED : PEEKING);

  function snapped(point: number | string | null): void {
    const expanded = point === EXPANDED;

    if (expanded !== open) onopen(expanded);
  }
</script>

{#if sheeted}
  <div
    bind:this={dock}
    bind:clientHeight={dockHeight}
    style:--inspector-peek={PEEKING}
    class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[min(78%,760px)] overflow-hidden"
  ></div>
  {#if dock !== null && dockHeight > 0}
    <!-- Vaul measures its snap offsets when the drawer mounts. -->
    {#key dockHeight}
      <Drawer.Root
        open={true}
        modal={false}
        dismissible={false}
        shouldScaleBackground={false}
        noBodyStyles
        repositionInputs={false}
        container={dock}
        snapPoints={POSITIONS}
        activeSnapPoint={snapPoint}
        onActiveSnapPointChange={snapped}
      >
        <Drawer.Content
          docked
          trapFocus={false}
          preventOverflowTextSelection={false}
          portalProps={{ to: dock }}
          data-expanded={open}
          onEscapeKeydown={(event) => event.preventDefault()}
          data-still={motion.still || undefined}
          class="canvas-chip absolute h-full min-h-0 overflow-hidden rounded-t-lg border border-b-0 border-border/60 [--initial-transform:calc(100%-var(--inspector-peek))] data-[expanded=true]:[--initial-transform:0px] data-[vaul-drawer-direction=bottom]:mt-0 data-[vaul-drawer-direction=bottom]:max-h-none"
        >
          <Drawer.Title class="sr-only">{m.editor_inspector()}</Drawer.Title>
          <aside aria-label={m.editor_inspector()} class="flex min-h-0 flex-1 flex-col">
            <div class="relative">
              <EditorGrip {open} {onopen} />
              <div class="absolute inset-y-0 right-2 flex items-center gap-0.5" data-vaul-no-drag>
                <EditorSave compact {view} {refusal} {onact} {onday} />
              </div>
            </div>
            <div class="flex min-h-0 flex-1 flex-col" data-vaul-no-drag>
              {@render children()}
            </div>
          </aside>
        </Drawer.Content>
      </Drawer.Root>
    {/key}
  {/if}
{:else}
  <!-- Beside the canvas, over nothing live: the kit's card, ambient glass. -->
  <Card.Root
    element="aside"
    aria-label={m.editor_inspector()}
    class="min-h-0 w-80 gap-0 rounded-none border-l border-border/60 py-0 ring-0"
  >
    {@render children()}
  </Card.Root>
{/if}

<style>
  /* Bits UI can replace Vaul's inline transform as a nested dialog opens. */
  :global([data-slot="drawer-content"][data-expanded="true"]) {
    --snap-point-height: 0px !important;
  }
</style>
