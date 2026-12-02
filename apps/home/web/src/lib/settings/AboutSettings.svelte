<!-- Settings › About SunReye: credits whose licences ask to be shown, CC BY 4.0's title, author, source, licence and changes. The spot prices' credit also stays beside them (ADR 12). The site data loaded is credited from the core's frame, none while none is loaded (ADR 26, 33); the region outline Home ships is credited always. -->
<script lang="ts">
  import type { Core } from "../api/core.ts";
  import DrillCard from "../components/drill-in/drill-card.svelte";
  import * as Item from "@sunreye/ui/item";
  import { m } from "../paraglide/messages.js";
  import SpotAttribution from "../SpotAttribution.svelte";

  let { core }: { core: Core } = $props();

  /** The credit of the site data loaded (ADR 33): none while none is, which the core says. */
  const loaded = $derived(core.aerialFrame());

  /** Whose data the region outlines Home ships are. */
  const outlines = $derived(core.outlineCredits());
</script>

<section aria-labelledby="about-credits" class="flex flex-col">
  <h2 id="about-credits" class="px-4 pt-4 text-[15px] font-medium">{m.about_credits()}</h2>
  <DrillCard class="drill:mt-2">
    <Item.Group class="gap-0 divide-y divide-border/60">
      <Item.Root class="rounded-none border-0">
        <Item.Content>
          <Item.Title class="text-[15px] font-normal">{m.about_car()}</Item.Title>
          <Item.Description class="line-clamp-none [&_a]:underline [&_a]:underline-offset-2">
            <a href="https://sketchfab.com/3d-models/61ddcbdbd3854c239e0c95bf60b00022">
              2024 Tesla Model 3 + Interior
            </a>
            {m.about_car_by()}
            <a href="https://sketchfab.com/tonielpro520">tonielpro520</a>,
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; {m.about_car_changed()}.
          </Item.Description>
        </Item.Content>
      </Item.Root>
      <Item.Root class="rounded-none border-0">
        <Item.Content>
          <Item.Title class="text-[15px] font-normal">{m.spot_title()}</Item.Title>
          <!-- The credit is its own paragraph, so it takes the description's look rather than nest in one. -->
          <SpotAttribution
            class="text-left text-sm leading-normal font-normal text-muted-foreground [&_a]:underline [&_a]:underline-offset-2"
          />
        </Item.Content>
      </Item.Root>
      {#await loaded then frame}
        {#if !("problem" in frame)}
          <Item.Root class="rounded-none border-0">
            <Item.Content>
              <Item.Title class="text-[15px] font-normal">{m.about_site()}</Item.Title>
              <Item.Description class="line-clamp-none [&_a]:underline [&_a]:underline-offset-2">
                {frame.credit}.
                <a href={frame.licenceUrl}>{frame.licence}</a>.
              </Item.Description>
            </Item.Content>
          </Item.Root>
        {/if}
      {/await}
      {#await outlines then credits}
        {#if !("problem" in credits)}
          {#each credits as outline (outline.region)}
            <Item.Root class="rounded-none border-0">
              <Item.Content>
                <Item.Title class="text-[15px] font-normal">{m.about_outline()}</Item.Title>
                <Item.Description class="line-clamp-none [&_a]:underline [&_a]:underline-offset-2">
                  {outline.credit}.
                  <a href={outline.licenceUrl}>{outline.licence}</a>.
                </Item.Description>
              </Item.Content>
            </Item.Root>
          {/each}
        {/if}
      {/await}
    </Item.Group>
  </DrillCard>
</section>
