<!--
  Back out of the roof view (ADR 32): it takes the views' place in the view bar and the view
  button's on a phone.
-->
<script lang="ts">
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";

  let { onback }: { onback: () => void } = $props();
</script>

<Button variant="ghost" onclick={onback}>
  <ArrowLeft />
  {m.editor_view_back()}
</Button>
