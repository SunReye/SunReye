<script lang="ts">
  import { Tooltip as TooltipPrimitive } from "bits-ui";
  import { cn } from "../utils.ts";
  import type { OverlayVariant, WithoutChildrenOrChild } from "../utils.ts";
  import TooltipPortal from "./tooltip-portal.svelte";
  import type { ComponentProps } from "svelte";

  let {
    ref = $bindable(null),
    class: className,
    sideOffset = 0,
    side = "top",
    children,
    arrowClasses,
    // Local: `variant`: a canvas chip (the card colour, no blur) instead of the inverse bubble, for what opens over the 3D canvas (ADR 21).
    variant = "inverse",
    portalProps,
    ...restProps
  }: TooltipPrimitive.ContentProps & {
    arrowClasses?: string;
    // A tooltip has no glass of its own: the inverse bubble stands in its place.
    variant?: Exclude<OverlayVariant, "glass"> | "inverse";
    portalProps?: WithoutChildrenOrChild<ComponentProps<typeof TooltipPortal>>;
  } = $props();
</script>

<TooltipPortal {...portalProps}>
  <TooltipPrimitive.Content
    bind:ref
    data-slot="tooltip-content"
    {sideOffset}
    {side}
    data-variant={variant}
    class={cn(
      // Local: enter and leave on the motion item's duration and easing, not tw-animate-css's 150ms and CSS `ease` defaults, which reduced motion does not collapse (ADR 0003, #38); instant-open enters too, since bits-ui's tooltip never matches data-open and the provider's 0 delay makes every open instant (#7).
      "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-[state=instant-open]:animate-in data-[state=instant-open]:fade-in-0 data-[state=instant-open]:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm z-50 w-fit max-w-xs origin-(--bits-tooltip-content-transform-origin) duration-(--motion-base) ease-(--motion-ease)",
      variant === "canvas-chip"
        ? "canvas-chip text-card-foreground ring-1 ring-border/60 elevation-1"
        : "bg-foreground text-background",
      className,
    )}
    {...restProps}
  >
    {@render children?.()}
    <TooltipPrimitive.Arrow>
      {#snippet child({ props })}
        <div
          class={cn(
            "size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] z-50 fill-foreground data-[side=bottom]:-translate-x-1/2 data-[side=bottom]:-translate-y-[calc(-50%_+_1px)] data-[side=left]:-translate-y-[calc(50%_-_3px)] data-[side=right]:translate-x-[calc(50%_+_2px)] data-[side=right]:translate-y-1/2 data-[side=top]:translate-x-1/2 data-[side=top]:translate-y-[calc(-50%_+_2px)]",
            variant === "canvas-chip" ? "canvas-chip" : "bg-foreground",
            arrowClasses,
          )}
          {...props}
        ></div>
      {/snippet}
    </TooltipPrimitive.Arrow>
  </TooltipPrimitive.Content>
</TooltipPortal>
