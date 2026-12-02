<!--
  What the context menu holds (ADR 31 *The menu*, #1016, #1017): its head, then the rows in groups,
  what is added in submenus. On touch a submenu replaces the rows, and the choice of it is kept
  here, so a new menu starts at the top.
-->
<script lang="ts">
  import type { Action } from "./editor.ts";
  import EditorMenuDrilled from "./EditorMenuDrilled.svelte";
  import EditorMenuGroups from "./EditorMenuGroups.svelte";
  import EditorMenuHead from "./EditorMenuHead.svelte";
  import type { Mode } from "./filter.ts";
  import type { Menu } from "./menu.ts";
  import type { Heading } from "./menu-shape.ts";
  import { hasWall, treeOf, type SubId } from "./menu-tree.ts";
  import { input } from "../shell/input.svelte.ts";

  let {
    menu,
    title,
    mode,
    toWire,
    microInverters,
    boundary,
    onact,
  }: {
    menu: Menu;
    title?: Heading | undefined;
    mode?: Mode | undefined;
    toWire: number;
    microInverters: boolean;
    boundary: HTMLElement | null;
    onact: (action: Action, chosen: "menu") => void;
  } = $props();

  const groups = $derived(treeOf(menu.items));
  const wall = $derived(hasWall(menu.items));

  /** The submenu drilled into, on touch. */
  let drilled = $state<SubId | null>(null);

  const opened = $derived(
    groups.flat().find((entry) => entry.kind === "sub" && entry.id === drilled),
  );
</script>

{#if opened?.kind === "sub"}
  <EditorMenuDrilled
    items={opened.items}
    {wall}
    {microInverters}
    onback={() => {
      drilled = null;
    }}
    {onact}
  />
{:else}
  <EditorMenuHead {title} {toWire} {microInverters} />
  <EditorMenuGroups
    {groups}
    {mode}
    {boundary}
    touch={input.overlay === "drawer"}
    {wall}
    {microInverters}
    ondrill={(sub) => {
      drilled = sub;
    }}
    {onact}
  />
{/if}
