<!--
  A row of a list (ADR 35 *The inspector*, #1025): 36 px, 44 px on touch, its name and one fact in
  place of a chevron, an icon on a top-level row only. A selected object's row is marked and
  scrolled to; the pointer over it outlines its object. A row that opens a list of its own shows
  a chevron after its fact.
-->
<script lang="ts">
  import type { Component } from "svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { Button } from "@sunreye/ui/button";

  let {
    label,
    fact,
    icon,
    dot,
    nested = false,
    marked = false,
    opens = false,
    onclick,
    onhover,
  }: {
    label: string;
    fact?: string | undefined;
    /** Top-level rows only. */
    icon?: Component<{ class?: string }> | undefined;
    /** A colour dot in the icon's place: a string's colour. */
    dot?: string | undefined;
    /** It stands under a row above it. */
    nested?: boolean;
    /** Its object is the one selected, or what Back came from. */
    marked?: boolean;
    /** A list of its own opens from it. */
    opens?: boolean;
    onclick: () => void;
    /** The pointer came over the row (true) or left it. */
    onhover: (over: boolean) => void;
  } = $props();

  /** A marked row is brought into view. */
  const reveal = (node: HTMLElement): void => {
    if (marked) node.scrollIntoView({ block: "nearest" });
  };
</script>

<Button
  variant="ghost"
  {@attach reveal}
  aria-current={marked ? "true" : undefined}
  class={[
    "h-auto min-h-9 w-full justify-start gap-3 rounded-md px-3 text-left text-sm font-normal whitespace-normal hover:bg-accent/60 motion-safe:hover:translate-y-0 touch:min-h-11",
    nested && "pl-9",
    marked && "bg-accent text-accent-foreground",
  ]}
  {onclick}
  onpointerenter={(event) => {
    if (event.pointerType !== "touch") onhover(true);
  }}
  onpointerleave={() => {
    onhover(false);
  }}
>
  {#if dot !== undefined}
    <span class="size-2.5 shrink-0 rounded-full" style:background={dot}></span>
  {:else if icon !== undefined}
    {@const Icon = icon}
    <Icon class="size-4 shrink-0 text-muted-foreground" />
  {/if}
  <span class="max-w-full min-w-0 shrink-0 grow truncate">{label}</span>
  {#if fact !== undefined}
    <span class="min-w-0 truncate text-muted-foreground tabular-nums">{fact}</span>
  {/if}
  {#if opens}
    <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
  {/if}
</Button>
