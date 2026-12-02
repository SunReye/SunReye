<!--
  The sun in the view bar (ADR 35 *The sun*, #1021): on every level it shows the instant's time and
  opens the time slider, in a popover with a mouse and a bottom drawer on touch (ADR 21). Where the
  filter in force keeps time the docked slider stands in for it, so it is not drawn. Without the
  plant's place it is greyed and says "Standort fehlt".
-->
<script lang="ts">
  import SunIcon from "@lucide/svelte/icons/sun";
  import { Button, buttonVariants } from "@sunreye/ui/button";
  import * as Popover from "@sunreye/ui/popover";
  import DrawerSheet from "../components/drawer-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import { input } from "../shell/input.svelte.ts";
  import EditorTime from "./EditorTime.svelte";
  import type { TimeAsked, TimeShown } from "./time.ts";
  import { clockOf } from "./zoned.ts";

  let {
    time,
    ontime,
  }: {
    /** None without the plant's place. */
    time: TimeShown | undefined;
    ontime: (asked: TimeAsked) => void;
  } = $props();

  let open = $state(false);

  const CHIP = "canvas-chip h-11 gap-1.5 px-3 tabular-nums ring-1 ring-border/60 elevation-1";
</script>

{#if time === undefined}
  <Button variant="ghost" class={CHIP} disabled>
    <SunIcon />
    {m.editor_sun_missing()}
  </Button>
{:else if !time.docked}
  <Popover.Root bind:open>
    <Popover.Trigger
      aria-label="{m.editor_sun()} {clockOf(time.minutes)}"
      class={buttonVariants({ variant: "ghost", class: [CHIP, open && "bg-accent"] })}
    >
      <SunIcon />
      {clockOf(time.minutes)}
    </Popover.Trigger>
    {#if input.overlay === "popover"}
      <Popover.Content side="top" class="w-[min(32rem,90vw)] p-0" variant="canvas-chip">
        <EditorTime {time} {ontime} />
      </Popover.Content>
    {/if}
  </Popover.Root>
  {#if input.overlay === "drawer"}
    <DrawerSheet bind:open label={m.editor_sun()}>
      <div class="px-4 pb-2"><EditorTime {time} {ontime} /></div>
    </DrawerSheet>
  {/if}
{/if}
