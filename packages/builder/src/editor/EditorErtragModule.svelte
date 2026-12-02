<!--
  A module picked on the Ertrag level (ADR 35, ADR 37, #1000): its energy over the year and each of
  its losses by name in the chain's order, in kWh and as a share of the light on its plane, beam
  and diffuse shading and the horizon each apart. One that makes nothing says so. A tint and these
  numbers, never a label in the scene.
-->
<script lang="ts">
  import type { Id, YearResults } from "@sunreye/scene";
  import type { Answered } from "../results/service.ts";
  import { m } from "../paraglide/messages.js";
  import { LOSS_ORDER, lossName } from "./loss-words.ts";
  import { energyText, shareText } from "./numbers.ts";

  let { id, year }: { id: Id; year: Answered<YearResults> | undefined } = $props();

  const module = $derived(
    year === undefined || "refused" in year.answer
      ? undefined
      : year.answer.modules.find((one) => one.id === id),
  );

  const losses = $derived(
    module === undefined
      ? []
      : LOSS_ORDER.flatMap((loss) => {
          const lost = module.losses[loss];

          return lost === undefined ? [] : [{ loss, lost }];
        }),
  );

  /** The light on the module's plane: what it delivers and every loss on the way. */
  const light = $derived((module?.energy ?? 0) + losses.reduce((sum, { lost }) => sum + lost, 0));
</script>

<section class="flex flex-col gap-3 px-1">
  {#if year === undefined}
    <p class="text-sm text-muted-foreground" role="status">{m.editor_ertrag_computing()}</p>
  {:else if year.stale}
    <p class="text-sm text-muted-foreground" role="status">{m.editor_ertrag_stale()}</p>
  {/if}
  {#if module !== undefined && losses.length === 0 && module.energy === 0}
    <p class="text-sm text-muted-foreground">{m.editor_ertrag_nothing()}</p>
  {:else if module !== undefined}
    <div class={["flex flex-col gap-3", year?.stale === true && "opacity-60"]}>
      <div class="flex items-baseline justify-between gap-2">
        <span class="text-sm text-muted-foreground">{m.editor_ertrag_energy()}</span>
        <span class="text-lg font-semibold tabular-nums">{energyText(module.energy)}</span>
      </div>
      <h3 class="text-sm font-medium">{m.editor_ertrag_losses()}</h3>
      <dl class="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 text-sm">
        {#each losses as { loss, lost } (loss)}
          <dt class="min-w-0 truncate">{lossName(loss)}</dt>
          <dd class="text-right tabular-nums">
            {lost < 0 ? "+" : "−"}{energyText(Math.abs(lost))}
          </dd>
          <dd class="text-right text-xs text-muted-foreground tabular-nums">
            {shareText(light > 0 ? Math.abs(lost) / light : 0)}
          </dd>
        {/each}
      </dl>
    </div>
  {/if}
</section>
