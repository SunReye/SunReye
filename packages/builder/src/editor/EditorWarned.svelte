<!--
  What the last step warned of an object, in words (ADR 35 *A warning*, #1028): under its row in a
  list and under its values on its page, nowhere else.
-->
<script lang="ts" module>
  // Where a warning shows on an object's page: under the value it names, else at the page's head,
  // above its values.
  import type { Notice } from "@sunreye/scene";

  type Warned = Notice["code"];

  /** A module's string: no inverter input was free for it, or no cut into equal strings held it. */
  export const ON_STRING: readonly Warned[] = ["no_free_input", "no_equal_cut"];

  /** A string's inverter and input: none was free for it. */
  export const ON_INPUT: readonly Warned[] = ["no_free_input"];

  /** The warnings a value of the page of an object of `kind` shows under it: none at its head. */
  export const underValues = (kind: string | undefined): readonly Warned[] =>
    kind === "module" ? ON_STRING : [];
</script>

<script lang="ts">
  import type { Id } from "@sunreye/scene";
  import { worded } from "./words.ts";

  let {
    warnings,
    ids,
    only,
    besides = [],
    nested = false,
  }: {
    warnings: readonly Notice[];
    /** The object, or its row's objects: a warning naming one of them is its. */
    ids: readonly Id[];
    /** Only warnings of these codes: those a value shows under it. */
    only?: readonly Notice["code"][];
    /** Not warnings of these codes: a page's head leaves its values' to them. */
    besides?: readonly Notice["code"][];
    /** Set in as a nested row is. */
    nested?: boolean;
  } = $props();

  const lines = $derived([
    ...new Set(
      warnings
        .filter(
          ({ code, ids: named }) =>
            named.some((id) => ids.includes(id)) &&
            (only?.includes(code) ?? true) &&
            !besides.includes(code),
        )
        .map(({ code }) => worded(code)),
    ),
  ]);
</script>

{#each lines as line (line)}
  <p aria-live="polite" class={["pb-1 text-xs text-warning", nested ? "px-6" : "px-3"]}>{line}</p>
{/each}
