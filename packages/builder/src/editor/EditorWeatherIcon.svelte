<!--
  The weather button's icon (ADR 23 *Builder*, #1022): of the layers' combination, what falls or
  hangs first, else the sky.
-->
<script lang="ts">
  import Cloud from "@lucide/svelte/icons/cloud";
  import CloudFog from "@lucide/svelte/icons/cloud-fog";
  import CloudLightning from "@lucide/svelte/icons/cloud-lightning";
  import CloudRain from "@lucide/svelte/icons/cloud-rain";
  import CloudSnow from "@lucide/svelte/icons/cloud-snow";
  import CloudSun from "@lucide/svelte/icons/cloud-sun";
  import SunIcon from "@lucide/svelte/icons/sun";
  import type { Layers } from "./weather-layers.ts";

  let { layers }: { layers: Layers } = $props();

  const SKIES = { clear: SunIcon, cloudy: CloudSun, overcast: Cloud, thunder: CloudLightning };

  const Icon = $derived.by(() => {
    if (layers.sky === "thunder") return CloudLightning;

    if (layers.fall === "snow") return CloudSnow;

    if (layers.fall === "rain") return CloudRain;

    return layers.fog ? CloudFog : SKIES[layers.sky];
  });
</script>

<Icon />
