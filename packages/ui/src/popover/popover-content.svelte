<script lang="ts">
  import { Popover as PopoverPrimitive } from "bits-ui";
  import { cn, type OverlayVariant, type WithoutChildrenOrChild } from "../utils.ts";
  import PopoverPortal from "./popover-portal.svelte";
  import type { ComponentProps } from "svelte";

  let {
    ref = $bindable(null),
    class: className,
    sideOffset = 4,
    align = "center",
    // Local: `variant`: a canvas chip instead of the glass, for what opens over the 3D canvas (ADR 21).
    variant = "glass",
    portalProps,
    ...restProps
  }: PopoverPrimitive.ContentProps & {
    variant?: OverlayVariant;
    portalProps?: WithoutChildrenOrChild<ComponentProps<typeof PopoverPortal>>;
  } = $props();
</script>

<PopoverPortal {...portalProps}>
  <PopoverPrimitive.Content
    bind:ref
    data-slot="popover-content"
    {sideOffset}
    {align}
    class={cn(
      // Local: the app's overlay glass, spring-in and elevation, timed by the motion tokens, instead of upstream's bg-popover, zoom, shadow and duration-100 (ADR 21, #750).
      "text-popover-foreground data-open:animate-spring-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 ring-foreground/10 flex flex-col gap-4 rounded-md p-4 text-sm elevation-3 ring-1 duration-(--motion-base) ease-(--motion-ease) z-50 w-72 origin-(--bits-popover-content-transform-origin) outline-hidden",
      variant === "canvas-chip" ? "canvas-chip" : "glass",
      className,
    )}
    {...restProps}
  />
</PopoverPortal>
