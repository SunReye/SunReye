<!--
  The time slider's bar (ADR 35 *Time slider*, *Zones*, #1003): along the canvas's top, the plant's
  day in a calendar and the time on a slider by the quarter hour, both on one line; Tag and Jahr
  play it, and the one playing stops; under it where the strings' production comes from. What it
  asks goes to the controller, which stops any play on any other input.
-->
<script lang="ts">
  import Play from "@lucide/svelte/icons/play";
  import Square from "@lucide/svelte/icons/square";
  import { Button } from "@sunreye/ui/button";
  import { Slider } from "@sunreye/ui/slider";
  import DateField from "../components/date-field.svelte";
  import { m } from "../paraglide/messages.js";
  import type { TimeAsked, TimeShown } from "./time.ts";

  let {
    time,
    ontime,
  }: {
    time: TimeShown;
    ontime: (asked: TimeAsked) => void;
  } = $props();

  /** The slider's step and the last quarter hour of a day, in minutes. */
  const STEP = 15;
  const LAST = 1425;

  // On the slider's step: a play's minutes between steps would have it snap them and answer
  // with a pick, which stops the play.
  const stepped = $derived(Math.min(Math.round(time.minutes / STEP) * STEP, LAST));

  const clock = $derived(
    `${String(Math.floor(time.minutes / 60)).padStart(2, "0")}:${String(time.minutes % 60).padStart(2, "0")}`,
  );

  const SOURCES = {
    measured: m.editor_time_measured,
    forecast: m.editor_time_forecast,
    clear: m.editor_time_clear,
  } as const;

  const PLAYS = [
    ["day", m.editor_time_day_short, m.editor_time_play_day],
    ["year", m.editor_time_year_short, m.editor_time_play_year],
  ] as const;
</script>

<div
  class="canvas-chip flex max-w-full flex-col gap-0.5 rounded-lg px-2 py-1 ring-1 ring-border/60 elevation-1"
  role="group"
  aria-label={m.editor_time()}
>
  <div class="flex min-w-0 items-center gap-2">
    <DateField
      variant="compact"
      canvas
      label={m.editor_time_day()}
      value={time.day}
      shortcut={{ text: m.editor_today(), value: time.today }}
      onchange={(day) => {
        ontime({ day, minutes: time.minutes });
      }}
    />
    <Slider
      type="single"
      class="min-w-20 flex-1"
      min={0}
      max={LAST}
      step={STEP}
      value={stepped}
      aria-label={m.editor_time_slider()}
      aria-valuetext={clock}
      onValueChange={(minutes: number) => {
        ontime({ day: time.day, minutes });
      }}
    />
    <span class="w-11 shrink-0 text-sm tabular-nums">{clock}</span>
    {#each PLAYS as [kind, text, play] (kind)}
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 gap-1 px-2"
        aria-label={time.playing === kind ? m.editor_time_stop() : play()}
        onclick={() => {
          ontime(time.playing === kind ? { stop: true } : { play: kind });
        }}
      >
        {#if time.playing === kind}<Square />{:else}<Play />{/if}
        <span class="max-sm:sr-only">{text()}</span>
      </Button>
    {/each}
  </div>
  <p class="flex gap-1.5 truncate px-1 text-xs text-muted-foreground" aria-live="polite">
    <span>{SOURCES[time.source]()}</span>
    {#if time.computing}
      <span>{m.editor_time_computing()}</span>
    {/if}
  </p>
</div>
