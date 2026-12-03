<!--
  A choice among ready roofs by word and, where a roof has one, a small picture (ADR 35 *The roof
  chooser*, #1035): the one in force is pressed, and a roof pressed is asked for. One that is
  already the roof stays pressed, so a second press changes nothing. On the page each picture
  stands over its word; in a canvas chip beside it, so the bar keeps its 36 px controls (ADR 21).
-->
<script lang="ts">
  import type { ReadyRoof } from "@sunreye/scene";
  import * as ToggleGroup from "@sunreye/ui/toggle-group";
  import { PICTURES, ROOF_WORDS } from "./roof-choices.ts";

  let {
    label,
    roofs,
    roof,
    pictured,
    onpick,
  }: {
    label: string;
    /** What it offers, in order. */
    roofs: readonly ReadyRoof[];
    /** The roof in force; one the list does not hold presses none. */
    roof: ReadyRoof | undefined;
    /** Where each tile's picture stands, as the five main roofs have one: over its word on the
     * page, beside it in a chip; none for the others. */
    pictured?: "over" | "beside";
    onpick: (roof: ReadyRoof) => void;
  } = $props();

  /** How each arrangement lays out its tiles and their pictures. */
  const LOOKS = {
    words: { variant: "outline", root: "flex-wrap justify-start", item: "", picture: "" },
    over: {
      variant: "outline",
      root: "grid w-full grid-cols-5 gap-1",
      item: "h-auto min-w-0 flex-col gap-1 px-1 py-1.5 text-xs",
      picture: "h-6 w-8",
    },
    beside: { variant: "default", root: "gap-0.5", item: "gap-1.5 px-2", picture: "h-5 w-7" },
  } as const;

  const look = $derived(LOOKS[pictured ?? "words"]);

  const held = $derived(roof !== undefined && roofs.includes(roof) ? roof : "");

  /** A tile pressed asks for its roof; the one in force pressed again gives "" and asks for none. */
  function chosen(next: string): void {
    const picked = roofs.find((each) => each === next);

    if (picked !== undefined && picked !== roof) onpick(picked);
  }
</script>

<ToggleGroup.Root
  type="single"
  variant={look.variant}
  aria-label={label}
  class={look.root}
  bind:value={() => held, chosen}
>
  {#each roofs as each (each)}
    <ToggleGroup.Item value={each} aria-label={ROOF_WORDS[each]()} class={look.item}>
      {#if look.picture !== "" && each in PICTURES}
        <svg
          viewBox="0 0 34 24"
          class={["fill-none stroke-current stroke-[1.3]", look.picture]}
          aria-hidden="true"
        >
          <rect x="3" y="3" width="28" height="18" />
          <path d={PICTURES[each as keyof typeof PICTURES]} />
        </svg>
      {/if}
      <span class="max-w-full truncate">{ROOF_WORDS[each]()}</span>
    </ToggleGroup.Item>
  {/each}
</ToggleGroup.Root>
