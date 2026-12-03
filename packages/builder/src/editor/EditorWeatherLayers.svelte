<!--
  The weather's layers (ADR 23 *Builder*, amended 2026-12-02, #1022): Gespeichert above them, on by
  default; then the sky, what falls, Nebel and Schnee liegt, each at one strength. While
  Gespeichert is on they show the stored weather; changing one stands a trial in for it.
-->
<script lang="ts">
  import { Checkbox } from "@sunreye/ui/checkbox";
  import { Segmented } from "@sunreye/ui/segmented";
  import { m } from "../paraglide/messages.js";
  import type { WeatherShown } from "./time.ts";
  import type { WeatherAsked } from "./weathering.ts";

  let { weather, onweather }: { weather: WeatherShown; onweather: (asked: WeatherAsked) => void } =
    $props();

  const SKIES = [
    ["clear", m.editor_weather_clear()],
    ["cloudy", m.editor_weather_cloudy()],
    ["overcast", m.editor_weather_overcast()],
    ["thunder", m.editor_weather_thunder()],
  ] as const;

  const FALLS = [
    ["none", m.editor_weather_none()],
    ["rain", m.editor_weather_rain()],
    ["snow", m.editor_weather_snow()],
  ] as const;

  const CHECKS = [
    ["fog", m.editor_weather_fog()],
    ["lying", m.editor_weather_lying()],
  ] as const;
</script>

<div class="flex flex-col gap-3 p-3">
  <label class="flex min-h-10 items-center gap-2 text-sm font-medium">
    <Checkbox
      checked={weather.stored}
      onCheckedChange={(on) => {
        if (on) onweather({ stored: true });
        else onweather({});
      }}
    />
    {m.editor_weather_stored()}
  </label>
  <Segmented
    canvas
    fill
    label={m.editor_weather_sky()}
    options={SKIES}
    value={weather.layers.sky}
    onchange={(sky) => {
      onweather({ sky });
    }}
  />
  <Segmented
    canvas
    fill
    label={m.editor_weather_fall()}
    options={FALLS}
    value={weather.layers.fall}
    onchange={(fall) => {
      onweather({ fall });
    }}
  />
  <div class="flex gap-4">
    {#each CHECKS as [layer, label] (layer)}
      <label class="flex min-h-10 items-center gap-2 text-sm">
        <Checkbox
          checked={weather.layers[layer]}
          onCheckedChange={(on) => {
            onweather({ [layer]: on });
          }}
        />
        {label}
      </label>
    {/each}
  </div>
</div>
