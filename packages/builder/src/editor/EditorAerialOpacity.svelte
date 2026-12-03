<!--
  The model's opacity over the aerial image (ADR 33): a slider from the least the model is drawn at
  to whole, in 5 % steps. The view bar holds it in a chip, the phone's view drawer in its row.
-->
<script lang="ts">
  import { Slider } from "@sunreye/ui/slider";
  import { m } from "../paraglide/messages.js";
  import { LEAST, type Underlay } from "./underlay.svelte.ts";

  let { aerial }: { aerial: Underlay } = $props();

  const percent = $derived(Math.round(aerial.opacity * 100));
</script>

<Slider
  type="single"
  min={LEAST * 100}
  max={100}
  step={5}
  value={percent}
  aria-label={m.editor_aerial_opacity()}
  aria-valuetext={`${percent} %`}
  onValueChange={(next: number) => {
    aerial.onopacity(next / 100);
  }}
/>
