<!--
  What the editor shows over its canvas beside the pointer (#908): Select's box while it is drawn,
  the snap that caught or what a tap made a line (#926), the value box (#924), the context menu
  (#923) the chip naming what a click would pick on another level (#1018), and a Wire drag's chip
  (#1024).
-->
<script lang="ts">
  import type { Action, View } from "./editor.ts";
  import EditorHover from "./EditorHover.svelte";
  import EditorMenu from "./EditorMenu.svelte";
  import { headingOf } from "./menu-shape.ts";
  import EditorNamed from "./EditorNamed.svelte";
  import EditorValues from "./EditorValues.svelte";
  import EditorWireChip from "./EditorWireChip.svelte";

  let {
    view,
    onact,
    ontype,
    onescape,
  }: {
    view: View;
    /** An action asked for, `chosen` from the menu. */
    onact: (action: Action, chosen?: "menu") => void;
    /** Values typed into the value box, one for each field. */
    ontype: (values: readonly number[]) => void;
    /** Esc from a field of the value box. */
    onescape: () => void;
  } = $props();
</script>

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
{#if view.snap !== undefined}
  <EditorNamed at={view.snap.at} name={view.snap.name} />
{:else if view.label !== undefined}
  <EditorNamed at={view.label.at} name={view.label.name} />
{/if}
{#if view.hover !== undefined && view.snap === undefined && view.label === undefined}
  <EditorHover hover={view.hover} />
{/if}
<EditorWireChip chip={view.chip} />
{#if view.values !== undefined}
  <EditorValues values={view.values} {ontype} {onescape} />
{/if}
{#if view.menu !== undefined}
  <EditorMenu
    menu={view.menu}
    title={headingOf(view)}
    mode={view.mode}
    toWire={view.toWire?.length ?? 0}
    microInverters={view.toWireKind === "microInverter"}
    {onact}
  />
{/if}
