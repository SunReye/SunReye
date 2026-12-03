<!--
  The warning before a roof change that would remove modules (ADR 35 *The roof chooser*, #1035):
  how many go, and the choice between changing the roof and keeping it.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Asked } from "./roof-change.ts";

  let { asked, onanswer }: { asked: Asked; onanswer: (go: boolean) => void } = $props();
</script>

<div role="alert" class="flex flex-col gap-2 px-1 text-sm">
  <p class="text-warning">{m.editor_roof_removes({ count: asked.modules })}</p>
  <div class="flex flex-wrap gap-2">
    <Button
      size="sm"
      onclick={() => {
        onanswer(true);
      }}
    >
      {m.editor_roof_change()}
    </Button>
    <Button
      size="sm"
      variant="outline"
      onclick={() => {
        onanswer(false);
      }}
    >
      {m.editor_roof_keep()}
    </Button>
  </div>
</div>
