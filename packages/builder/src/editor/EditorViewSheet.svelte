<!--
  What a phone's one view button holds (ADR 35 *Three conditions*, #1029): the cameras and the 3D
  camera's presets, the aerial image's toggle where the host lends one, the sun's time slider, which
  Ertrag docks above the bar elsewhere, and the weather's layers. Each is one request to the
  controller, as the view bar's own are.
-->
<script lang="ts">
  import { m } from "../paraglide/messages.js";
  import type { View } from "./editor.ts";
  import type { ComponentProps } from "svelte";
  import EditorTime from "./EditorTime.svelte";
  import EditorTimeSource from "./EditorTimeSource.svelte";
  import EditorViewCameras from "./EditorViewCameras.svelte";
  import EditorWeatherLayers from "./EditorWeatherLayers.svelte";
  import type { TimeAsked } from "./time.ts";
  import type { WeatherAsked } from "./weathering.ts";

  type Cameras = ComponentProps<typeof EditorViewCameras>;

  let {
    view,
    seen,
    switchable,
    aerial,
    onlook,
    ontime,
    onweather,
  }: Cameras & {
    view: View;
    ontime: (asked: TimeAsked) => void;
    onweather: (asked: WeatherAsked) => void;
  } = $props();
</script>

{#snippet heading(text: string)}
  <h3 class="px-1 text-xs font-medium text-muted-foreground">{text}</h3>
{/snippet}

<div class="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-2" data-vaul-no-drag>
  <EditorViewCameras {seen} {switchable} {aerial} {onlook} />
  <section class="flex flex-col gap-1.5">
    {@render heading(m.editor_sun())}
    {#if view.time === undefined}
      <p class="px-1 text-sm text-muted-foreground">{m.editor_sun_missing()}</p>
    {:else}
      <EditorTime time={view.time} stacked {ontime} />
      <EditorTimeSource time={view.time} />
    {/if}
  </section>
  <section class="flex flex-col gap-1.5">
    {@render heading(m.editor_weather())}
    <EditorWeatherLayers weather={view.weather} {onweather} />
  </section>
</div>
