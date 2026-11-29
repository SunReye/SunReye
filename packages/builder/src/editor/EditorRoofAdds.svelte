<!--
  What is added onto the selected roof face (ADR 35 *Roof chimneys*, #948): a roof chimney in its
  usual size, in the free place nearest the face's middle. The new chimney is picked.
-->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";
  import type { Action } from "./editor.ts";
  import { ADD_CHIMNEY } from "./roof-adding.ts";

  let { onact }: { onact: (action: Action) => void } = $props();
</script>

<section class="flex flex-col gap-1" aria-label={m.editor_add_roof_item()}>
  <h3 class="text-sm font-medium">{m.editor_add_roof_item()}</h3>
  <Button
    variant="ghost"
    size="sm"
    class="justify-start"
    onclick={() => {
      onact(ADD_CHIMNEY);
    }}
  >
    {m.editor_roof_chimney()}
  </Button>
</section>
