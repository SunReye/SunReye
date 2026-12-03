<!--
  The canvas's bottom zones (ADR 35 *Zones*, #929, #1020): the status line at the left and the view
  bar in the middle, in one row; above the view bar, only while there is one, Ertrag's time bar
  (#1003) or Wire's toolbar and its bar naming the string a drag made (#960, #1023); at the lower
  right the irradiance map's legend, "My house is here" while the aerial image shows (ADR 33), and
  on a phone undo and "+". The aerial image's credit stands under the status line. On a canvas too
  narrow for the row the status line goes above the view bar. The host leaves them out under a
  pulled-up inspector sheet, so no two overlays overlap; over a pulled-down one they stand above
  its peek.
-->
<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { Editor, View } from "./editor.ts";
  import type { Underlay } from "./underlay.svelte.ts";
  import EditorPhone from "./EditorPhone.svelte";
  import EditorPhoneView from "./EditorPhoneView.svelte";
  import EditorStatus from "./EditorStatus.svelte";
  import EditorBarZone from "./EditorBarZone.svelte";
  import EditorZoneAbove from "./EditorZoneAbove.svelte";
  import EditorZoneRight from "./EditorZoneRight.svelte";
  import { layout, PEEK } from "./layout.svelte.ts";

  type Above = ComponentProps<typeof EditorZoneAbove>;

  type Right = ComponentProps<typeof EditorZoneRight>;

  let {
    view,
    sighted,
    note,
    both = false,
    canvas,
    aerial,
    placing = $bindable(),
    onact,
    editing,
  }: {
    view: View;
    /** The irradiance maps, shown by a legend where the filter in force draws them; none where it
     * does not. */
    sighted?: Right["sighted"];
    note?: Right["note"];
    /** The Plan and the 3D camera side by side: each canvas holds its own view bar. */
    both?: boolean;
    /** The canvas whose view bar stands here. */
    canvas: string | undefined;
    /** The aerial image, where the host lends one. */
    aerial?: Underlay | undefined;
    /** The next click on a canvas is "My house is here". */
    placing: boolean;
    onact: Above["onact"];
    /** The editor what the view bar and the time bar ask goes to; none until it opens. */
    editing: () => Editor | undefined;
  } = $props();

  // The view bar here is the first canvas's: the editor's default.
  const onlook: ComponentProps<typeof EditorBarZone>["onlook"] = (asked) => {
    editing()?.look(asked);
  };

  const ontime: Above["ontime"] = (asked) => {
    editing()?.time(asked);
  };

  const onnext: Above["onnext"] = (action) => {
    editing()?.act(action, "next");
  };

  const onenter: Above["onenter"] = (entry) => {
    editing()?.enter(entry);
  };

  const onweather: ComponentProps<typeof EditorBarZone>["onweather"] = (asked) => {
    editing()?.weather(asked);
  };

  const seen = $derived(both || canvas === undefined ? undefined : view.cameras[canvas]);

  /** The aerial image shows: its credit stands, and "My house is here" where the host asks for
   * the place and no roof view is open. */
  const shown = $derived(aerial?.shown === true ? aerial : undefined);

  const here = $derived(
    shown?.onhere !== undefined && !Object.values(view.cameras).some(({ kind }) => kind === "roof"),
  );
</script>

<div
  class="pointer-events-none absolute inset-x-3 z-10 @container"
  style:bottom="{layout.sheeted ? PEEK + 12 : 12}px"
>
  <div class="zones grid gap-2">
    <div class="above"><EditorZoneAbove {view} {onact} {ontime} {onnext} {onenter} /></div>
    <div class="status flex min-w-0 flex-col items-start gap-1">
      <div class="pointer-events-auto max-w-full">
        <EditorStatus {view} />
      </div>
      {#if shown !== undefined}
        <p class="canvas-chip max-w-full truncate rounded px-2 py-0.5 text-xs opacity-80">
          {shown.credit}
        </p>
      {/if}
    </div>
    {#if seen !== undefined && !layout.phone}
      <div class="bar pointer-events-auto">
        <EditorBarZone {view} {seen} {aerial} {onlook} {ontime} {onweather} />
      </div>
    {/if}
    <div class="right"><EditorZoneRight {here} bind:placing {sighted} {note} /></div>
    {#if layout.phone}
      <div class="phone pointer-events-auto"><EditorPhone {onact} /></div>
    {/if}
  </div>
</div>
{#if layout.phone && seen !== undefined}
  <EditorPhoneView {view} {seen} switchable {aerial} {onlook} {ontime} {onweather} />
{/if}

<style>
  /* One row of status line, view bar and the right's overlays, the time or Wire's bar above the
     view bar; the right's column spans both rows, so nothing in it lies over them. */
  .zones {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    grid-template-areas:
      ". above right"
      "status bar right";
    align-items: end;
  }

  /* Too narrow for the row: the right's overlays, then the status line with a phone's undo and
     "+" beside it, each on a row of its own above the view bar, which has the canvas's width. */
  @container (width < 46rem) {
    .zones {
      grid-template-areas:
        "above above above"
        "right right right"
        "status status phone"
        "bar bar bar";
    }
  }

  .above {
    grid-area: above;
  }

  /* Stretched: the credit's unbroken line truncates within its column. */
  .status {
    grid-area: status;
  }

  /* Wider than the canvas, it scrolls sideways rather than run under another overlay. */
  .bar {
    grid-area: bar;
    justify-self: center;
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    /* Room for the buttons' rings and shadows, which the scroll would clip. */
    padding: 0.25rem;
    margin: -0.25rem;
  }

  .right {
    grid-area: right;
    justify-self: end;
  }

  .phone {
    grid-area: phone;
    justify-self: end;
  }
</style>
