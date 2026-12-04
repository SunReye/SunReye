<!-- Apply and any refusal reported by the caller (ADR 21). -->
<script lang="ts">
  import { Button } from "@sunreye/ui/button";
  import { Spinner } from "@sunreye/ui/spinner";
  import { m } from "../../paraglide/messages.js";
  import type { Refusal, Refused } from "./editable.ts";

  let {
    changed,
    pending,
    done,
    problem,
    refusal,
    allowed,
    onapply,
  }: {
    changed: boolean;
    pending: boolean;
    done: boolean;
    problem: Refused | undefined;
    /** Says a refused or mismatched apply; an editor whose applies are never refused has none. */
    refusal?: Refusal | undefined;
    /** Whether the core's funnel would take the new value. */
    allowed: boolean;
    onapply: () => void;
  } = $props();

  const disabled = $derived(!changed || pending || done || problem !== undefined || !allowed);
</script>

{#if problem}
  {@render refusal?.(problem)}
{/if}

<Button size="lg" class="h-11 w-full text-[15px]" {disabled} aria-busy={pending} onclick={onapply}>
  {#if pending}<Spinner aria-hidden="true" />{/if}
  {m.editor_apply()}
</Button>
