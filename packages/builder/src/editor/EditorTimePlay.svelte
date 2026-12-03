<!--
  One of the time slider's plays (ADR 35 *Time slider*, #1003): Tag or Jahr, which stops while it
  plays. Its word shows beside the icon, except on a narrow bar that has no room, where it is
  read aloud only; `worded` shows it always.
-->
<script lang="ts">
  import Play from "@lucide/svelte/icons/play";
  import Square from "@lucide/svelte/icons/square";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { TimeAsked, TimeShown } from "./time.ts";

  let {
    kind,
    word,
    read,
    time,
    worded = false,
    ontime,
  }: {
    kind: "day" | "year";
    /** Its word, as the desktop's popover shows it. */
    word: string;
    /** What it reads as to a screen reader while it is not playing. */
    read: string;
    time: TimeShown;
    worded?: boolean;
    ontime: (asked: TimeAsked) => void;
  } = $props();

  const playing = $derived(time.playing === kind);
</script>

<Button
  variant={worded ? "outline" : "ghost"}
  class="shrink-0"
  aria-label={playing ? m.editor_time_stop() : read}
  onclick={() => {
    ontime(playing ? { stop: true } : { play: kind });
  }}
>
  {#if playing}<Square />{:else}<Play />{/if}
  <span class={{ "max-sm:sr-only": !worded }}>{word}</span>
</Button>
