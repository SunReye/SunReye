<!--
  The bottom drawer (ADR 21): open or closed, no snap points. It follows the finger, settles back
  open or closes on a pull down, and plays `soft` when a drag lets go. Instant on the still tier.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Drawer from "@sunreye/ui/drawer";
  import { haptics } from "@sunreye/ui/haptics";
  import { motion } from "../motion/tier.svelte.ts";

  let {
    open = $bindable(false),
    label,
    id,
    titled = false,
    children,
    class: className = "",
  }: {
    open?: boolean;
    label: string;
    id?: string;
    /** Shows the label as the heading. */
    titled?: boolean;
    children: Snippet;
    class?: string;
  } = $props();

  let sheet: HTMLElement | null = $state(null);
  const nested = Drawer.inDrawerContent();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
</script>

<Root bind:open shouldScaleBackground={false} onRelease={() => haptics.soft()}>
  <Drawer.Content
    bind:ref={sheet}
    {...id === undefined ? {} : { id }}
    tabindex={-1}
    data-still={motion.still || undefined}
    onOpenAutoFocus={() => {
      // Focus the drawer, not its first control: opening should not paint a focus ring.
      sheet?.focus();
    }}
    class={[
      "glass-ambient mx-auto max-w-xl outline-none pb-[max(1rem,env(safe-area-inset-bottom))]",
      nested &&
        "data-[vaul-drawer-direction=bottom]:max-h-[min(calc(70dvh-var(--bar-clear,0px)),720px)]",
      className,
    ]}
  >
    <Drawer.Title
      class={titled ? "px-4 pt-3 pb-3 text-center text-[15px] leading-snug" : "sr-only"}
    >
      {label}
    </Drawer.Title>
    {@render children()}
  </Drawer.Content>
</Root>
