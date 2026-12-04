<!--
  The views' button of the view bar (ADR 32, #927, #1020): its menu, closed until asked for, flies
  the 3D camera to a preset view.
-->
<script lang="ts">
  import Rotate3d from "@lucide/svelte/icons/rotate-3d";
  import { Button } from "@sunreye/ui/button";
  import ChoicePicker from "../components/choice-picker.svelte";
  import { m } from "../paraglide/messages.js";
  import { PRESETS } from "./presets.ts";
  import type { Asked } from "./views.ts";

  let open = $state(false);
  const choices = PRESETS.map(([value, label]) => ({ value, label: label() }));

  let { onlook }: { onlook: (asked: Asked) => void } = $props();
</script>

<Button
  variant="ghost"
  size="icon"
  aria-label={m.builder_views()}
  aria-haspopup="dialog"
  aria-expanded={open}
  onclick={() => (open = true)}
>
  <Rotate3d />
</Button>
<ChoicePicker bind:open label={m.builder_views()} options={choices} onchoose={onlook} />
