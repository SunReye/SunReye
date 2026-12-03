<!--
  The bake after a Save (ADR 35 *Who bakes*, #1052): asks whether to bake the saved scene, then
  shows the passes' progress with Abbrechen on the same responsive dialog or drawer.
-->
<script lang="ts">
  import { createSubscriber } from "svelte/reactivity";
  import { Button } from "@sunreye/ui/button";
  import { Progress } from "@sunreye/ui/progress";
  import ResponsiveSheet from "../components/responsive-sheet.svelte";
  import { m } from "../paraglide/messages.js";
  import type { BakePrompt } from "./bake-prompt.ts";

  let { prompt }: { prompt: BakePrompt | undefined } = $props();

  const subscribe = $derived(
    prompt === undefined ? undefined : createSubscriber((update) => prompt.listen(update)),
  );

  const bake = $derived.by(() => {
    subscribe?.();

    return prompt?.state;
  });

  const open = $derived(bake !== undefined);

  const label = $derived(
    bake?.state === "baking" ? m.editor_bake_running() : m.editor_bake_title(),
  );

  function accept(): void {
    void prompt?.accept();
  }

  function decline(): void {
    prompt?.decline();
  }

  function cancel(): void {
    prompt?.cancel();
  }

  function closed(): void {
    if (bake?.state === "baking") cancel();
    else if (bake?.state === "asking") decline();
  }
</script>

<ResponsiveSheet
  bind:open={
    () => open,
    (next) => {
      if (!next) closed();
    }
  }
  {label}
  titled
>
  {#if bake?.state === "asking"}
    <div class="flex flex-col gap-3 px-4 pb-1">
      <p class="text-sm text-muted-foreground">{m.editor_bake_hint()}</p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onclick={decline}>{m.editor_bake_no()}</Button>
        <Button onclick={accept}>{m.editor_bake_yes()}</Button>
      </div>
    </div>
  {:else if bake?.state === "baking"}
    <div class="flex flex-col gap-3 px-4 pb-1">
      <div class="flex flex-col gap-2">
        <Progress
          aria-label={m.editor_bake_progress()}
          value={bake.done}
          max={bake.total > 0 ? bake.total : 1}
        />
        {#if bake.total > 0}
          <p role="status" class="text-sm text-muted-foreground tabular-nums">
            {m.editor_bake_passes({ done: bake.done, total: bake.total })}
          </p>
        {/if}
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onclick={cancel}>{m.editor_bake_cancel()}</Button>
      </div>
    </div>
  {/if}
</ResponsiveSheet>
