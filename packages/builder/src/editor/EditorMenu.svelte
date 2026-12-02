<!--
  The in-scene context menu (ADR 31, #923, #1016): the kit's context menu, opened at the editor's
  own point and kept wholly inside the canvas. A title over one line of facts for an object, rows
  of icon, word and key in groups, the mode in force ticked. The verbs for the selection the
  filter offers and, on a sloped roof face, the ready dormers, on empty ground where the filter
  draws, the ready roofs (#928), where it picks obstacles, the obstacles (#950); one that cannot be
  done here says why instead of being chosen.
-->
<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import * as ContextMenu from "@sunreye/ui/context-menu";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import type { Menu } from "./menu.ts";
  import { iconOf } from "./menu-icons.ts";
  import { labelOf } from "./menu-words.ts";
  import { grouped, keyOf, type Heading } from "./menu-shape.ts";
  import type { Mode } from "./filter.ts";
  import { worded } from "./words.ts";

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

  const groups = $derived(grouped(menu.items));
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
        {#if title !== undefined}
          <div class="grid gap-px px-2 pt-1.5 pb-1.5">
            <span class="text-[12.5px] font-semibold">{title.name}</span>
            {#if title.facts !== undefined}
              <span class="text-[11px] text-muted-foreground">{title.facts}</span>
            {/if}
          </div>
          <ContextMenu.Separator />
        {/if}
        {#if toWire > 0}
          <p class="px-2 py-1.5 text-xs text-muted-foreground">
            {microInverters
              ? m.editor_wire_selected_micro_inverters({ count: toWire })
              : m.editor_wire_selected({ count: toWire })}
          </p>
        {/if}
        {#each groups as group, at (group[0]?.action)}
          {#if at > 0}
            <ContextMenu.Separator />
          {/if}
          {#each group as item (item.action)}
            {@const { action, why } = item}
            {@const Icon = iconOf(action)}
            {@const key = keyOf(action)}
            <ContextMenu.Item
              variant={action === "delete" ? "destructive" : "default"}
              disabled={why !== undefined}
              aria-current={action === mode ? "true" : undefined}
              class="min-h-7 flex-wrap gap-x-2 gap-y-0 px-2 py-0.5 text-[12.5px] touch:min-h-10.5"
              onSelect={(event) => {
                // The controller closes the menu where the step is taken; a refused one leaves it open.
                event.preventDefault();
                onact(action, "menu");
              }}
            >
              <span class="flex size-4 shrink-0 items-center justify-center">
                {#if Icon !== undefined}
                  <Icon class="size-[15px] opacity-75" />
                {/if}
              </span>
              <span class="flex-1">{labelOf(item, microInverters)}</span>
              {#if action === mode}
                <Check data-slot="tick" class="size-3.5" aria-label={m.editor_menu_current()} />
              {:else if key !== undefined}
                <ContextMenu.Shortcut class="font-mono text-[10.5px] tracking-normal">
                  {key}
                </ContextMenu.Shortcut>
              {/if}
              {#if why !== undefined}
                <!-- Cannot be done here: it says why instead of being chosen. -->
                <span class="basis-full pl-6 text-[10.5px] leading-tight text-muted-foreground">
                  {worded(why)}
                </span>
              {/if}
            </ContextMenu.Item>
          {/each}
        {/each}
      </ContextMenu.Content>
    </ContextMenu.Root>
  {/key}
{/if}
