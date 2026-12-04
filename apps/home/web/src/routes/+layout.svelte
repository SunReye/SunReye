<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { language } from "../lib/i18n/language.svelte.ts";
  import Document from "../lib/shell/Document.svelte";
  import { provideAccess } from "../lib/shell/access.svelte.ts";
  import { stream } from "../lib/live/stream.svelte.ts";
  import { connectCore } from "../lib/shell/core.ts";
  import Boot from "../lib/shell/Boot.svelte";
  import Shell from "../lib/shell/Shell.svelte";
  import "../app.css";

  let { children }: { children: Snippet } = $props();

  const core = connectCore();

  const access = provideAccess();

  const protectedRoute = () =>
    page.route.id !== null && page.route.id !== "/" && page.route.id !== "/gallery";

  let checking = $state(true);
  const waiting = $derived(checking && protectedRoute());

  async function checkAccess(): Promise<void> {
    try {
      if ((await access.check(core)) && protectedRoute()) {
        access.opened(false);
        await goto("#/", { replace: true });
      }
    } finally {
      checking = false;
    }
  }

  onMount(() => {
    void checkAccess();
  });

  // One stream for the connection chip and the glide's stall; none around sign-in and setup.
  $effect(() => (access.bare || waiting ? undefined : stream.follow(core)));
</script>

<Document {core} />
<!-- Sign-in and setup go bare, so the page is never remounted under another parent. -->
<!-- Messages are no state: a new language renders the app anew; the route keeps its place. -->
{#key language.current}
  {#if waiting}
    <Boot />
  {:else}
    <Shell
      shell={access.bare ? "bare" : undefined}
      current={page.route.id}
      admin={access.admin}
      {goto}
    >
      {@render children()}
    </Shell>
  {/if}
{/key}
