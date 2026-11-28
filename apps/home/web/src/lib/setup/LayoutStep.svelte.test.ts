import "../../app.css";
import { afterEach, expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { connect } from "../api/core.ts";
import { m } from "../paraglide/messages.js";
import { locales, setLocale } from "../paraglide/runtime.js";
import LayoutStep from "./LayoutStep.svelte";

// Setup's layout step on a phone (ADR 21): its title whole.

/** A core that answers nothing: the editor stays loading under the header. */
const core = () =>
  connect({ base: "http://core.test/", fetch: () => Promise.withResolvers<Response>().promise });

function step() {
  return render(LayoutStep, {
    core: core(),
    step: 4,
    count: 5,
    onback: () => {},
    ondone: () => {},
  });
}

afterEach(async () => {
  await page.viewport(414, 896);
});

const SIZES = locales.flatMap((locale) => [390, 320].map((width) => [width, locale] as const));

test.each(SIZES)(
  "at %i px in %s the step's title shows in full, in the drill-in's header",
  async (width, locale) => {
    onTestFinished(() => setLocale("de", { reload: false }));
    await setLocale(locale, { reload: false });
    await page.viewport(width, 844);
    await step();

    const title = page.getByRole("heading", { name: m.layout_title() });

    await expect.element(title).toBeVisible();

    const shown = title.element();

    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
    expect(shown.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    expect(shown.closest("[data-drill=header]")).not.toBeNull();

    const done = page.getByRole("button", { name: m.setup_finish() });

    await expect.element(done).toBeVisible();
    expect(done.element().getBoundingClientRect().right).toBeLessThanOrEqual(width);
  },
);
