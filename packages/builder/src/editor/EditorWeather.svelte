<!--
  The weather in the view bar (ADR 23 *Builder*, amended 2026-12-02, #1022): a button showing an
  icon of the layers' combination, and a dot while a trial stands in for the stored weather; it
  opens the layers in a popover with a mouse and a bottom drawer on touch (ADR 21).
-->
<script lang="ts">
  import { buttonVariants } from "@sunreye/ui/button";
  import * as Popover from "@sunreye/ui/popover";
  import DrawerSheet from "../components/drawer-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import { input } from "../shell/input.svelte.ts";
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

<Popover.Root bind:open>
  <Popover.Trigger
    aria-label={named}
    title={named}
    data-trial={!weather.stored}
    class={buttonVariants({
      variant: "ghost",
      class: [
        "relative canvas-chip size-11 ring-1 ring-border/60 elevation-1",
        open && "bg-accent",
      ],
    })}
  >
    <EditorWeatherIcon layers={weather.layers} />
    {#if !weather.stored}
      <span class="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary"></span>
    {/if}
  </Popover.Trigger>
  {#if input.overlay === "popover"}
    <Popover.Content side="top" class="w-[min(24rem,90vw)] p-0" variant="canvas-chip">
      <EditorWeatherLayers {weather} {onweather} />
    </Popover.Content>
  {/if}
</Popover.Root>
{#if input.overlay === "drawer"}
  <DrawerSheet bind:open label={m.editor_weather()}>
    <EditorWeatherLayers {weather} {onweather} />
  </DrawerSheet>
{/if}
