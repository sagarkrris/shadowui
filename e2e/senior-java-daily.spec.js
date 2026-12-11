import { expect, test } from "@playwright/test";
import { SENIOR_JAVA_DAILY_SETS } from "../lib/seniorJavaDaily.mjs";

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`daily Java navigation, full answers, and layout at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    await page.goto("/senior-java-interview");
    await page.getByRole("link", { name: "Daily SDE-3 practice sets" }).click();
    await expect(page.getByRole("heading", { name: "Daily SDE-3 Java interview practice" })).toBeVisible();
    for (const [index, set] of SENIOR_JAVA_DAILY_SETS.entries()) {
      const count = set.questionCount ?? 12;
      await page.goto("/senior-java-interview/daily");
      const link = page.locator(`a[href="/senior-java-interview/daily/${set.slug}"]`);
      await expect(link).toHaveCount(1);
      await link.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`${set.slug}$`));
      await expect(page.locator("h1")).toHaveText(set.title);
      await expect(page.locator("article h3")).toHaveCount(count);
      await expect(page.locator("article").getByText("Say aloud:")).toHaveCount(count);
      await expect(page.locator("article").getByText("Follow-ups:", { exact: true })).toHaveCount(count);
      await expect(page.getByText(`${count} QUESTIONS`, { exact: false })).toBeVisible();
      if (set.number === 9) {
        for (const label of ["Root cause:", "Evidence:", "Fix:", "Trade-offs:"]) {
          await expect(page.locator("article").getByText(label, { exact: true })).toHaveCount(count);
        }
        await expect(page.locator("article")).toContainText("Atomic state + notification outbox");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      expect(await page.locator("[data-reader-scroll]").evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      const nav = page.getByRole("navigation", { name: "Practice sets", exact: true });
      if (index > 0) await expect(nav.getByRole("link", { name: `← Set ${set.number - 1}` })).toHaveAttribute("href", `/senior-java-interview/daily/${SENIOR_JAVA_DAILY_SETS[index - 1].slug}`);
      if (index < SENIOR_JAVA_DAILY_SETS.length - 1) await expect(nav.getByRole("link", { name: `Set ${set.number + 1} →` })).toHaveAttribute("href", `/senior-java-interview/daily/${SENIOR_JAVA_DAILY_SETS[index + 1].slug}`);
      else await expect(nav.getByText("Latest set")).toBeVisible();
      const ids = await page.locator("article [id]").evaluateAll(elements => elements.map(element => element.id));
      expect(new Set(ids).size).toBe(ids.length);
      if (set.number >= 7) {
        const code = String(set.number).padStart(2, "0");
        await expect(page.locator("article")).toContainText(`S${code}-Q01–S${code}-Q${String(count).padStart(2, "0")}`);
        const skip = page.getByRole("link", { name: "Skip to reading" });
        await skip.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#reader-main")).toBeFocused();
        await page.screenshot({ path: test.info().outputPath(`java-daily-set${code}-${viewport.width}-top.png`) });
        await page.locator("article pre").last().scrollIntoViewIfNeeded();
        await page.screenshot({ path: test.info().outputPath(`java-daily-set${code}-${viewport.width}-coding.png`) });
      }
    }
  });
}

test("daily sitemap has one entry per set and unknown dates return 404", async ({ page, request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  for (const set of SENIOR_JAVA_DAILY_SETS) {
    expect(xml.split(`/senior-java-interview/daily/${set.slug}</loc>`).length - 1).toBe(1);
  }
  const response = await page.goto("/senior-java-interview/daily/2026-10-08-set-99");
  expect(response.status()).toBe(404);
});

test("set 40 opens directly at the active-grant coding question", async ({ page }) => {
  const route = "/senior-java-interview/daily/2026-11-25-set-40";
  const fragment = "12-given-a-snapshot-of-grant-intervals-count-active-grants-at-many-times-without-scanning-every-interval-again";
  await page.goto(`${route}#${fragment}`);
  const target = page.locator("article h3:target");
  await expect(target).toHaveText(/count active grants at many times/);
  await expect(target).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("equals 2 active grants");
});

test("set 41 opens a shared bookmark to the timeline comparison", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-11-26-set-41";
  const fragment = "12-find-every-time-window-where-two-policy-decision-histories-disagree-how-do-you-compare-them-in-one-pass";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const target = page.locator("article h3:target");
  await expect(target).toHaveText(/where two policy decision histories disagree/);
  await expect(target).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("[2, 4) and [6, 8)");
});

test("set 42 links from its previous set and supports a direct scheduling bookmark", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-11-26-set-42";
  await page.goto("/senior-java-interview/daily/2026-11-26-set-41");
  const nav = page.getByRole("navigation", { name: "Practice sets", exact: true });
  await nav.getByRole("link", { name: "Set 42 →" }).click();
  await expect(page).toHaveURL(new RegExp(`${route}$`));
  await expect(nav.getByRole("link", { name: "← Set 41" })).toHaveAttribute("href", "/senior-java-interview/daily/2026-11-26-set-41");

  const fragment = "12-one-writable-connection-monopolizes-a-loop-how-would-you-schedule-bounded-turns";
  const bookmarkedPage = await page.context().newPage();
  await bookmarkedPage.setViewportSize({ width: 390, height: 844 });
  const response = await bookmarkedPage.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const target = bookmarkedPage.locator("article h3:target");
  await expect(target).toHaveText(/schedule bounded turns/);
  await expect(target).toBeInViewport();
  await expect(bookmarkedPage.locator("article pre").last()).toContainText("First three turns: A → B → C.");
});

test("set 43 opens a mobile session bookmark and links back to the daily index", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-11-27-set-43";
  const fragment = "12-a-late-event-bridges-two-sessions-how-can-a-java-service-maintain-the-correct-sessions-online";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const target = page.locator("article h3:target");
  await expect(target).toHaveText(/maintain the correct sessions online/);
  await expect(target).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("Resulting session: [10, 24].");

  const bottomNav = page.getByRole("navigation", { name: "Practice sets, bottom" });
  await expect(bottomNav.getByRole("link", { name: "← Set 42" })).toHaveAttribute("href", "/senior-java-interview/daily/2026-11-26-set-42");
  await bottomNav.getByRole("link", { name: "All sets" }).click();
  await expect(page).toHaveURL(/\/senior-java-interview\/daily$/);
  await expect(page.getByRole("link", { name: "Event-time completeness and safe replay" })).toHaveAttribute("href", route);
});

test("set 44 supports a mobile bookmark and navigation to the previous set", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-11-30-set-44";
  const fragment = "12-two-fifo-queues-share-one-drain-worker-which-prefixes-finish-the-most-jobs-within-a-fixed-budget";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const target = page.locator("article h3:target");
  await expect(target).toHaveText(/Which prefixes finish the most jobs/);
  await expect(target).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("Total duration: 6 ms; jobs: 3.");

  const bottomNav = page.getByRole("navigation", { name: "Practice sets, bottom" });
  await bottomNav.getByRole("link", { name: "← Set 43" }).click();
  await expect(page).toHaveURL(/\/daily\/2026-11-27-set-43$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 44 →" })).toHaveAttribute("href", route);
});

test("set 45 follows set 44 across the month boundary and keeps its coding bookmark", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-01-set-45";
  await page.goto("/senior-java-interview/daily/2026-11-30-set-44");
  await page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 45 →" }).click();
  await expect(page).toHaveURL(new RegExp(`${route}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Restart behavior and recovery evidence");

  const fragment = "12-links-fail-one-at-a-time-during-an-incident-can-you-answer-all-connectivity-queries-without-rebuilding-the-graph-after-every-failure";
  await page.goto(`${route}#${fragment}`);
  await expect(page.locator("article h3:target")).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("Answers in incident order: yes, no, no.");
  await expect(page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 44" })).toHaveAttribute("href", "/senior-java-interview/daily/2026-11-30-set-44");
});

test("set 46 can be bookmarked at the ambiguity exercise on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-02-set-46";
  const fragment = "12-an-old-format-concatenated-variable-length-tags-without-separators-how-do-you-detect-ambiguous-decoding";
  const response = await page.goto(route + "#" + fragment);
  expect(response.status()).toBe(200);
  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText(/detect ambiguous decoding/);
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("2 = ambiguous");

  const bottomNav = page.getByRole("navigation", { name: "Practice sets, bottom" });
  const previous = bottomNav.getByRole("link", { name: "← Set 45" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-01-set-45$/);
  const nav = page.getByRole("navigation", { name: "Practice sets", exact: true });
  await expect(nav.getByRole("link", { name: "Set 46 →" })).toHaveAttribute("href", route);
});

test("set 47 opens a mobile coding bookmark and returns to its daily index entry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-03-set-47";
  const fragment = "12-two-ordered-migration-scripts-share-temporary-space-how-many-interleavings-stay-within-budget-throughout";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const exercise = page.getByRole("heading", { level: 3, name: /interleavings stay within budget/ });
  await expect(exercise).toBeInViewport();
  await expect(exercise).toHaveAttribute("id", fragment);
  await expect(page.locator("article pre").last()).toContainText("ways[i][j] = north + west");

  const bottomNav = page.getByRole("navigation", { name: "Practice sets, bottom" });
  const indexLink = bottomNav.getByRole("link", { name: "All sets" });
  await indexLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/senior-java-interview\/daily$/);
  await expect(page.getByRole("link", { name: "Reversible changes during rolling releases" })).toHaveAttribute("href", route);
});

test("set 48 keeps its prefix exercise bookmark and links back to set 47 on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-04-set-48";
  const fragment = "11-how-can-you-count-keys-under-a-retiring-prefix-in-a-sorted-java-inventory-without-scanning-its-matches";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText(/count keys under a retiring prefix/);
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").first()).toContainText("return end - start");

  const bottomNav = page.getByRole("navigation", { name: "Practice sets, bottom" });
  const previous = bottomNav.getByRole("link", { name: "← Set 47" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-03-set-47$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 48 →" })).toHaveAttribute("href", route);
});

test("set 49 exposes the fleet-health exercise as a mobile bookmark", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-07-set-49";
  const fragment = "12-after-each-status-change-find-the-longest-healthy-run-in-an-ordered-fleet";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText(/find the longest healthy run/);
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("cross = L.suffix + R.prefix");

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 48" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-04-set-48$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 49 →" })).toHaveAttribute("href", route);
});

test("set 50 keeps a mobile replay bookmark and distinguishes two sets on the same date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-07-set-50";
  const fragment = "11-find-the-minimum-replay-rate-for-a-fixed-deadline";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText("11. Find the minimum replay rate for a fixed deadline");
  await expect(exercise).toBeInViewport();

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 49" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-07-set-49$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 50 →" })).toHaveAttribute("href", route);
});

test("set 51 opens a shared mobile repair bookmark and links back to set 50", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-07-set-51";
  const fragment = "12-find-the-cheapest-set-of-repair-nodes-that-covers-all-flagged-leaves";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);
  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText("12. Find the cheapest set of repair nodes that covers all flagged leaves");
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("min(cost[u], split)");

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 50" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-07-set-50$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 51 →" })).toHaveAttribute("href", route);
});

test("set 52 keeps a coding bookmark and a reciprocal link to set 51", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-08-set-52";
  const fragment = "11-find-the-shortest-distinguishing-prefix-for-each-fixed-width-evidence-identifier";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);

  const exercise = page.locator("article h3:target");
  await expect(exercise).toContainText("shortest distinguishing prefix");
  await expect(exercise).toBeInViewport();

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 51" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-07-set-51$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 52 →" })).toHaveAttribute("href", route);
});

test("set 53 opens a mobile correction exercise bookmark and links back to set 52", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-09-set-53";
  const fragment = "11-find-every-time-span-when-exactly-one-of-two-audiences-was-serving-a-stale-decision";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);

  const exercise = page.locator("article h3:target");
  await expect(exercise).toContainText("exactly one of two audiences");
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").nth(1)).toContainText("append or merge [t, u)");

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 52" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-08-set-52$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 53 →" })).toHaveAttribute("href", route);
});

test("set 54 preserves an audit path bookmark and links to the other set on the same date", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const route = "/senior-java-interview/daily/2026-12-09-set-54";
  const fragment = "12-find-evidence-checks-that-appear-on-every-successful-audit-path";
  const response = await page.goto(`${route}#${fragment}`);
  expect(response.status()).toBe(200);

  const exercise = page.locator("article h3:target");
  await expect(exercise).toHaveText("12. Find evidence checks that appear on every successful audit path");
  await expect(exercise).toBeInViewport();
  await expect(page.locator("article pre").last()).toContainText("if total == 0: return NO_ROUTE");

  const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
    .getByRole("link", { name: "← Set 53" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/daily\/2026-12-09-set-53$/);
  await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
    .getByRole("link", { name: "Set 54 →" })).toHaveAttribute("href", route);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test(`set 55 keeps its purge exercise bookmark and adjacent link at ${viewport.width}px`, async ({ page }) => {
    const route = "/senior-java-interview/daily/2026-12-11-set-55";
    const fragment = "12-reduce-recursive-purge-requests-to-the-minimal-set-of-paths";
    await page.setViewportSize(viewport);
    const response = await page.goto(`${route}#${fragment}`);
    expect(response.status()).toBe(200);
    const exercise = page.locator("article h3:target");
    await expect(exercise).toHaveText("12. Reduce recursive purge requests to the minimal set of paths");
    await expect(exercise).toBeInViewport();
    await expect(page.locator("article pre").last()).toContainText("emit node.requestedPath");
    expect(await page.locator("article pre").evaluateAll(blocks =>
      blocks.every(block => block.scrollWidth <= block.clientWidth))).toBe(true);
    const wrappedLines = await page.locator("article pre code").evaluateAll(listings =>
      listings.flatMap(listing => {
        const source = listing.firstChild;
        const range = document.createRange();
        let offset = 0;
        return source.textContent.split("\n").filter(line => {
          range.setStart(source, offset);
          range.setEnd(source, offset + line.length);
          offset += line.length + 1;
          const rows = new Set(Array.from(range.getClientRects(), rect => rect.top));
          return rows.size > 1;
        });
      }));
    expect(wrappedLines).toEqual([]);

    const previous = page.getByRole("navigation", { name: "Practice sets, bottom" })
      .getByRole("link", { name: "← Set 54" });
    await previous.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/daily\/2026-12-09-set-54$/);
    await expect(page.getByRole("navigation", { name: "Practice sets", exact: true })
      .getByRole("link", { name: "Set 55 →" })).toHaveAttribute("href", route);
  });
}
