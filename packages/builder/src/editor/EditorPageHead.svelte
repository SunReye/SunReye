<!--
  A page's head (ADR 35 *The inspector*, #1025): back to where it came from, its name, the line of
  facts under it, and at its right the "⋯" that opens the object's menu, or on a list the "＋"
  that adds. Ertrag's pages have no "⋯": they edit nothing. Where a sheet peeks, a tap on the title pulls it up.
-->
<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { Button } from "@sunreye/ui/button";
  import DrillHeader from "../components/drill-in/drill-header.svelte";
  import { m } from "../paraglide/messages.js";
  import type { Action, Entry, View } from "./editor.ts";
  import EditorPlus from "./EditorPlus.svelte";
  import { anchorOf } from "./menu-anchor.ts";
  import { headOf, type Kinded } from "./page-head.ts";
  import { kindPlus, plusOf } from "./plus.ts";

  let {
    view,
    kinded,
    onback,
    onact,
    onenter,
    onmenu,
    onopen,
  }: {
    view: View;
    /** A kind of what stands on a building is open as a page of its own. */
    kinded?: Kinded | undefined;
    onback: () => void;
    onact: (action: Action) => void;
    onenter: (entry: Entry) => void;
    /** The "⋯" was pressed: the menu opens at this point of the canvases' frame. */
    onmenu: (at: [number, number]) => void;
    /** A tap on its title pulls the sheet up, where one peeks. */
    onopen?: (() => void) | undefined;
  } = $props();

  const head = $derived(headOf(view, kinded));

  const page = $derived(kinded === undefined && view.inspected.length > 0);

  const groups = $derived(
    kinded === undefined ? plusOf(view) : kindPlus(kinded.name, view.openings),
  );
</script>

{#snippet action()}
  {#if page && view.level !== "ertrag"}
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={m.editor_more()}
      onclick={(event) => {
        const at = anchorOf(event.currentTarget);

        if (at !== undefined) onmenu(at);
      }}
    >
      <Ellipsis />
    </Button>
  {:else if !page}
    <EditorPlus {groups} {onact} {onenter} />
  {/if}
{/snippet}

<DrillHeader
  back={head.back}
  title={head.title}
  sub={head.sub}
  {onback}
  {action}
  onpress={onopen}
/>
