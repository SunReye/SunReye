<!-- A latitude and a longitude, typed as text with the locale's decimal key; `coordinate` reads them. -->
<script lang="ts">
  import TextField from "../components/text-field.svelte";
  import { m } from "../paraglide/messages.js";

  let {
    latitude = $bindable(),
    longitude = $bindable(),
    readonly = false,
  }: { latitude: string; longitude: string; readonly?: boolean } = $props();
</script>

<div class="grid grid-cols-2 gap-3">
  <TextField
    label={m.plant_latitude()}
    inputmode="decimal"
    autocomplete="off"
    required
    {readonly}
    bind:value={latitude}
  />
  <TextField
    label={m.plant_longitude()}
    inputmode="decimal"
    autocomplete="off"
    required
    {readonly}
    bind:value={longitude}
  />
</div>
