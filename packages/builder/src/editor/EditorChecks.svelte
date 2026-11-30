<!--
  The limits a string, an input, an AC circuit or its micro-inverters are over (ADR 34, #961,
  #973), one line each beside it on the Strings level, naming the figure and the limit. A warning
  only: the plant may already exist.
-->
<script lang="ts">
  import type { Check } from "@sunreye/scene";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { checkWords } from "./check-words.ts";
  import type { Wiring } from "./strings.ts";

  let { checks, wiring }: { checks: readonly Check[] | undefined; wiring: Wiring } = $props();

  /** The module counts of the strings `check` concerns, and how many inputs their inverter has. */
  function named({ ids, device }: Check) {
    const counts = ids.flatMap(
      (id) => wiring.strings.find((string) => string.id === id)?.count ?? [],
    );

    return {
      counts: counts.join(", "),
      inputs: wiring.devices.find(({ id }) => id === device)?.inputs ?? 0,
    };
  }
</script>

{#each checks ?? [] as check (`${check.code} ${check.figure} ${check.limit}`)}
  <p role="status" class="flex items-start gap-1.5 px-1 pl-3 text-xs text-warning">
    <TriangleAlert class="mt-0.5 size-3 shrink-0" />
    <span>{checkWords(check, named(check))}</span>
  </p>
{/each}
