<!--
  What the host shows on the Surroundings level before its objects (ADR 33): Home's site action.
  The adds of what stands on the ground are the list's "＋" (#1025).
-->
<script lang="ts">
  import { surroundingsOf } from "./surroundings.ts";

  const lent = surroundingsOf();
  const hosted = $derived(lent());
</script>

{#if hosted}
  {@render hosted()}
{/if}
