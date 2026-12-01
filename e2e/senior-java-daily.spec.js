import { expect, test } from "@playwright/test";
import { SENIOR_JAVA_DAILY_SETS } from "../lib/seniorJavaDaily.mjs";

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`daily Java navigation, full answers, and layout at ${viewport.width}px`, async ({ page }) => {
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
