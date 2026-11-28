<!--
  Setup's PV layout step (ADR 21, 35): the editor fills the screen under the setup's progress and
  back. "Done" always carries on, a layout saved or not: without 3D it is the only way on.
-->
<script lang="ts">
  import * as Card from "@sunreye/ui/card";
  import { DrillHeader } from "@sunreye/builder/controls";
  import type { Core } from "../api/core.ts";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { Button } from "@sunreye/ui/button";
  import { m } from "../paraglide/messages.js";

  let {
    core,
    step,
    count,
    onback,
    ondone,
  }: {
    core: Core;
    step: number;
    count: number;
    onback: () => void;
    ondone: () => void;
  } = $props();

  const webgl2 = document.createElement("canvas").getContext("webgl2") !== null;
</script>

<main class="flex h-dvh flex-col">
  <DrillHeader
    back={m.setup_title()}
    title={m.layout_title()}
    sub={m.setup_progress({ step, count })}
    {onback}
    class="glass-ambient"
  >
    {#snippet action()}
      <Button onclick={ondone}>{m.setup_finish()}</Button>
    {/snippet}
  </DrillHeader>
  <!-- The builder sizes itself to the screen; here it takes what the header leaves. -->
  <div class="min-h-0 flex-1 [&>div]:h-full">
    {#if webgl2}
      <!-- Loaded when the step shows, so the steps before it carry no three.js. -->
      {#await import("../editor/HomeEditor.svelte")}
        <Skeleton class="size-full rounded-none" role="status" aria-label={m.builder_loading()} />
      {:then { default: HomeEditor }}
        <HomeEditor {core} />
      {/await}
    {:else}
      <div class="grid h-full place-items-center p-4">
        <Card.Root class="max-w-sm gap-2 p-4">
          <p class="font-medium">{m.builder_no_webgl()}</p>
          <p class="text-muted-foreground">{m.layout_later()}</p>
        </Card.Root>
      </div>
    {/if}
  </div>
</main>
