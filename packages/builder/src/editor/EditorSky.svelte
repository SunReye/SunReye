<!--
  The sun and the weather, last in the view bar (ADR 35 *The view bar*, #1021, #1022).
-->
<script lang="ts">
  import type { View } from "./editor.ts";
  import EditorSun from "./EditorSun.svelte";
  import EditorWeather from "./EditorWeather.svelte";
  import type { TimeAsked } from "./time.ts";
  import type { WeatherAsked } from "./weathering.ts";

  let {
    view,
    ontime,
    onweather,
  }: {
    view: View;
    ontime: (asked: TimeAsked) => void;
    onweather: (asked: WeatherAsked) => void;
  } = $props();
</script>

<EditorSun time={view.time} {ontime} />
<EditorWeather weather={view.weather} {onweather} />
