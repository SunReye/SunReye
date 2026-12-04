<!--
  A form or picker (ADR 21): a dialog by the rail, and a bottom drawer on a phone or inside another
  drawer on touch.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Dialog from "@sunreye/ui/dialog";
  import { inDrawerContent } from "@sunreye/ui/drawer";
  import { motion } from "../motion/tier.svelte.ts";
  import { input } from "../shell/input.svelte.ts";
  import DrawerSheet from "./drawer-sheet.svelte";
  import { preventNativeMenu } from "./native-menu.ts";

  let {
    open = $bindable(false),
    label,
    id,
    titled = false,
    picker = false,
    children,
    class: className = "",
  }: {
    open?: boolean;
    label: string;
    id?: string | undefined;
    /** Shows the label as the heading; a form that names itself keeps it for screen readers. */
    titled?: boolean;
    /** Pickers use the same touch drawer at every width. */
    picker?: boolean;
    children: Snippet;
    class?: string;
  } = $props();

  let dialog: HTMLElement | null = $state(null);
  const nested = inDrawerContent();

  const useDrawer = $derived(
    input.shell === "bar" || ((nested || picker) && input.overlay === "drawer"),
  );

  const identity = $derived(id === undefined ? {} : { id });
  const heading = $derived(titled ? "px-4 pt-4 text-center text-[15px] leading-snug" : "sr-only");
</script>

{#if useDrawer}
  <DrawerSheet bind:open {label} {...identity} {titled} class={className}>
    {@render children()}
  </DrawerSheet>
{:else}
  <Dialog.Root bind:open>
    <Dialog.Content
      bind:ref={dialog}
      {...identity}
      tabindex={-1}
      showCloseButton={picker}
      oncontextmenu={picker ? preventNativeMenu : undefined}
      data-still={motion.still || undefined}
      onOpenAutoFocus={(e) => {
        // Focus the dialog, not its first control: a mouse open should not paint a focus ring.
        e.preventDefault();
        dialog?.focus();
      }}
      class="glass-ambient flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 {className}"
    >
      <Dialog.Title class={heading}>
        {label}
      </Dialog.Title>
      <!-- The glass keeps its edge; the content scrolls and fades inside it (ADR 21). -->
      <div class="min-h-0 overflow-y-auto py-3 scroll-fade-y no-scrollbar">
        {@render children()}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
