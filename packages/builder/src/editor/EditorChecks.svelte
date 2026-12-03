<!--
  The limits a string, an input, an AC circuit or its micro-inverters are over (ADR 34, #961,
  #973), one line each beside it on the Strings level, naming the figure and the limit, and for
  micro-inverters how many and, on a circuit, which. A warning only: the plant may already exist.
-->
<script lang="ts">
  import type { Check, Id, Notice } from "@sunreye/scene";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { checkWords, isMicroInverters, microInvertersOf } from "./check-words.ts";
  import type { Wiring } from "./strings.ts";
  import EditorWarned from "./EditorWarned.svelte";

  let {
    checks,
    wiring,
    warnings = [],
    about = [],
  }: {
    checks: readonly Check[] | undefined;
    wiring: Wiring;
    /** The last step's warnings, and the objects whose are shown under the checks (#1028). */
    warnings?: readonly Notice[];
    about?: readonly Id[];
  } = $props();

  /** The module counts of the strings `check` concerns, how many inputs their inverter has, and
   * the micro-inverters a micro-inverter's line covers. */
  function named(check: Check) {
    const { ids, device } = check;

    const counts = ids.flatMap(
      (id) => wiring.strings.find((string) => string.id === id)?.count ?? [],
    );

    return {
      counts: counts.join(", "),
      inputs: wiring.devices.find(({ id }) => id === device)?.inputs ?? 0,
      ...(isMicroInverters(check) && { who: microInvertersOf(check, wiring.circuits) }),
    };
  }
</script>

{#each checks ?? [] as check (`${check.code} ${check.figure} ${check.limit}`)}
  <p role="status" class="flex items-start gap-1.5 px-1 pl-3 text-xs text-warning">
    <TriangleAlert class="mt-0.5 size-3 shrink-0" />
    <span>{checkWords(check, named(check))}</span>
  </p>
{/each}
<EditorWarned {warnings} ids={about} />
