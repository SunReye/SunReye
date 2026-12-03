<!--
  The in-scene context menu (ADR 31, #923, #1016): the kit's context menu, opened at the editor's
  own point and kept wholly inside the canvas. A title over one line of facts for an object, rows
  of icon, word and key in groups, the mode in force ticked. The verbs for the selection the
  filter offers and, on a sloped roof face, the ready dormers, on empty ground where the filter
  draws, the ready roofs (#928), where it picks obstacles, the obstacles (#950); one that cannot be
  done here says why instead of being chosen.
-->
<script lang="ts">
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import EditorMenuList from "./EditorMenuList.svelte";
  import type { Menu } from "./menu.ts";
  import type { Heading } from "./menu-shape.ts";
  import type { Mode } from "./filter.ts";

  let {
    menu,
    title,
    mode,
    toWire = 0,
    microInverters = false,
    onact,
  }: {
    menu: Menu;
    /** What the menu is about: its object's list name and its facts; none on empty ground. */
    title?: Heading | undefined;
    /** The mode in force: its row is ticked in place of its key. */
    mode?: Mode | undefined;
    /** How many modules Wire has to wire: the menu says so over its items. */
    toWire?: number;
    /** What Wire has to wire are micro-inverters, wired into AC circuits (#972). */
    microInverters?: boolean;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();

  /** Where the menu opens, in the canvas: the kit places it from here and inside the canvas. */
  let anchor = $state<HTMLElement>();
</script>

<span
  bind:this={anchor}
  class="pointer-events-none absolute size-0"
  style:left="{menu.at[0]}px"
  style:top="{menu.at[1]}px"
></span>
{#if anchor !== undefined}
  <!-- Open while it is mounted: the controller closes it (Esc, a click, a step), so the kit's own dismissal and its scroll lock, which would swallow the canvas's click, stay off. -->
  <!-- A second right click is a new point: the kit does not follow a moved anchor, so the menu opens anew. -->
  {#key menu.at}
    <ContextMenu.Root open>
      <ContextMenu.Content
        variant="canvas-chip"
        customAnchor={anchor}
        collisionBoundary={anchor.parentElement}
        side="bottom"
        align="start"
        sideOffset={0}
        collisionPadding={4}
        preventScroll={false}
        aria-label={m.editor_menu()}
        class="w-[214px] touch:w-[236px]"
        onEscapeKeydown={(event) => {
          event.preventDefault();
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
        oncontextmenu={(event) => {
          // Opened on the right button's press: where the browser's menu follows the release, it lands here.
          event.preventDefault();
        }}
      >
        <EditorMenuList
          {menu}
          {title}
          {mode}
          {toWire}
          {microInverters}
          boundary={anchor.parentElement}
          {onact}
        />
      </ContextMenu.Content>
    </ContextMenu.Root>
  {/key}
{/if}
