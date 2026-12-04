<script lang="ts">
  import { Drawer as DrawerPrimitive } from "vaul-svelte";
  import { cn } from "../utils.ts";
  import type { WithoutChildrenOrChild } from "../utils.ts";
  import DrawerOverlay from "./drawer-overlay.svelte";
  import DrawerPortal from "./drawer-portal.svelte";
  import { markDrawerContent } from "./content-context.ts";
  import type { ComponentProps } from "svelte";

  let {
    ref = $bindable(null),
    class: className,
    portalProps,
    docked = false,
    children,
    ...restProps
  }: DrawerPrimitive.ContentProps & {
    portalProps?: WithoutChildrenOrChild<ComponentProps<typeof DrawerPortal>>;
    /** A persistent drawer with its own dock and handle. */
    docked?: boolean;
  } = $props();

  markDrawerContent();

  // Bits UI marks every dialog modal, including Vaul's nonmodal docks.
  function nonmodal(node: HTMLElement): void {
    node.setAttribute("aria-modal", "false");
  }
</script>

<DrawerPortal {...portalProps}>
  {#if !docked}<DrawerOverlay />{/if}
  <DrawerPrimitive.Content
    bind:ref
    {@attach docked ? nonmodal : undefined}
    data-slot="drawer-content"
    class={cn(
      // Local: glass-modal (the theme item's tokens) instead of upstream's bg-popover (#39); elevation step 4 (#58).
      !docked && "glass-modal",
      "elevation-4 text-popover-foreground flex h-auto flex-col text-sm data-[vaul-drawer-direction=bottom]:rounded-t-xl data-[vaul-drawer-direction=bottom]:border-t data-[vaul-drawer-direction=left]:rounded-r-xl data-[vaul-drawer-direction=left]:border-r data-[vaul-drawer-direction=right]:rounded-l-xl data-[vaul-drawer-direction=right]:border-l data-[vaul-drawer-direction=top]:rounded-b-xl data-[vaul-drawer-direction=top]:border-b group/drawer-content fixed z-50 data-[vaul-drawer-direction=bottom]:inset-x-0 data-[vaul-drawer-direction=bottom]:bottom-0 data-[vaul-drawer-direction=bottom]:mt-24 data-[vaul-drawer-direction=bottom]:max-h-[80vh] data-[vaul-drawer-direction=left]:inset-y-0 data-[vaul-drawer-direction=left]:start-0 data-[vaul-drawer-direction=left]:w-3/4 data-[vaul-drawer-direction=right]:inset-y-0 data-[vaul-drawer-direction=right]:end-0 data-[vaul-drawer-direction=right]:w-3/4 data-[vaul-drawer-direction=top]:inset-x-0 data-[vaul-drawer-direction=top]:top-0 data-[vaul-drawer-direction=top]:mb-24 data-[vaul-drawer-direction=top]:max-h-[80vh] data-[vaul-drawer-direction=left]:sm:max-w-sm data-[vaul-drawer-direction=right]:sm:max-w-sm",
      className,
    )}
    {...restProps}
  >
    <!-- Local: the prototype's grip (40 px, boxy) instead of upstream's 100 px pill. -->
    {#if !docked}
      <div
        aria-hidden="true"
        class="bg-foreground/20 mx-auto mt-2.5 mb-1 hidden h-1.5 w-10 shrink-0 rounded-sm group-data-[vaul-drawer-direction=bottom]/drawer-content:block"
      ></div>
    {/if}
    {@render children?.()}
  </DrawerPrimitive.Content>
</DrawerPortal>
