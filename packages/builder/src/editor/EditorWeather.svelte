<!--
  The weather in the view bar (ADR 23 *Builder*, amended 2026-12-02, #1022): a button showing an
  icon of the layers' combination, and a dot while a trial stands in for the stored weather; it
  opens the layers in a popover with a mouse and a bottom drawer on touch (ADR 21).
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import ResponsiveSheet from "../components/responsive-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import EditorWeatherIcon from "./EditorWeatherIcon.svelte";
  import EditorWeatherLayers from "./EditorWeatherLayers.svelte";
  import type { WeatherShown } from "./time.ts";
  import type { WeatherAsked } from "./weathering.ts";

  let { weather, onweather }: { weather: WeatherShown; onweather: (asked: WeatherAsked) => void } =
    $props();

  let open = $state(false);

  const named = $derived(
    weather.stored ? m.editor_weather() : `${m.editor_weather()}: ${m.editor_weather_trial()}`,
  );
</script>

<Button
  aria-label={named}
  aria-haspopup="dialog"
  aria-expanded={open}
  title={named}
  data-trial={!weather.stored}
  variant="ghost"
  size="icon"
  class={["relative", open && "bg-accent"]}
  onclick={() => (open = true)}
>
  <EditorWeatherIcon layers={weather.layers} />
  {#if !weather.stored}
    <span class="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"></span>
  {/if}
</Button>
<ResponsiveSheet bind:open label={m.editor_weather()} titled picker>
  <EditorWeatherLayers {weather} {onweather} />
</ResponsiveSheet>
