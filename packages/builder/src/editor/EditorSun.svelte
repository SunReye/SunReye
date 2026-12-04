<!--
  The sun in the view bar (ADR 35 *The sun*, #1021): on every level it shows the instant's time and
  opens the time slider, in a popover with a mouse and a bottom drawer on touch (ADR 21). Where the
  filter in force keeps time the docked slider stands in for it, so it is not drawn. Without the
  plant's place it is greyed and says "Standort fehlt".
-->
<script lang="ts">
  import SunIcon from "@lucide/svelte/icons/sun";
  import { Button } from "@sunreye/ui/button";
  import ResponsiveSheet from "../components/responsive-sheet.svelte";
  import { m } from "../paraglide/messages.js";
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
</script>

{#if time === undefined}
  <Button variant="ghost" class="tabular-nums" disabled>
    <SunIcon />
    {m.editor_sun_missing()}
  </Button>
{:else if !time.docked}
  <Button
    aria-label="{m.editor_sun()} {clockOf(time.minutes)}"
    aria-haspopup="dialog"
    aria-expanded={open}
    variant="ghost"
    class={["tabular-nums", open && "bg-accent"]}
    onclick={() => (open = true)}
  >
    <SunIcon />
    {clockOf(time.minutes)}
  </Button>
  <ResponsiveSheet bind:open label={m.editor_sun()} titled picker>
    <div class="px-5 pb-2"><EditorTime {time} {ontime} /></div>
  </ResponsiveSheet>
{/if}
