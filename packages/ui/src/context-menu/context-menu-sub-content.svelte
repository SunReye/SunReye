<script lang="ts">
  import { ContextMenu as ContextMenuPrimitive } from "bits-ui";
  import { cn, type OverlayVariant, type WithoutChildrenOrChild } from "../utils.ts";
  import ContextMenuPortal from "./context-menu-portal.svelte";
  import type { ComponentProps } from "svelte";

  let {
    ref = $bindable(null),
    class: className,
    align = "start",
    alignOffset = -3,
    // Local: `variant`: a canvas chip instead of the glass, for what opens over the 3D canvas (ADR 21).
    variant = "glass",
    portalProps,
    // Local: the scroll fade (ADR 21, #753), as the menu's: the items scroll in an inner viewport.
    children,
    ...restProps
  }: ContextMenuPrimitive.SubContentProps & {
    variant?: OverlayVariant;
    portalProps?: WithoutChildrenOrChild<ComponentProps<typeof ContextMenuPortal>>;
  } = $props();
</script>

<ContextMenuPortal {...portalProps}>
  <ContextMenuPrimitive.SubContent
    bind:ref
    data-slot="context-menu-sub-content"
    {align}
    {alignOffset}
    class={cn(
      // Local: the app's overlay glass, spring-in and elevation, timed by the motion tokens, instead of upstream's bg-popover, zoom, shadow and duration-100 (ADR 21, #750).
      // bits-ui's sub-content sets the menu's variables, `--bits-menu-content-*`, not the context menu's.
      "data-open:animate-spring-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 text-popover-foreground min-w-32 rounded-md border p-1 elevation-3 duration-(--motion-base) ease-(--motion-ease) z-50 origin-(--bits-menu-content-transform-origin) flex max-h-(--bits-menu-content-available-height) flex-col overflow-hidden",
      variant,
      className,
    )}
    {...restProps}
  >
    <!-- Local: the glass keeps its edge and the list fades and scrolls inside it. -->
    <div
      data-slot="context-menu-sub-viewport"
      class="min-h-0 overflow-x-hidden overflow-y-auto scroll-fade-y no-scrollbar"
    >
      {@render children?.()}
    </div>
  </ContextMenuPrimitive.SubContent>
</ContextMenuPortal>
