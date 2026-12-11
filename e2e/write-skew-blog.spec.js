import { expect, test } from '@playwright/test';
import { gotoSeededApp } from './helpers/app.js';

const title = 'Prevent Write Skew in PostgreSQL from Java';
const route = '/tech-blogs/java-postgres-write-skew';
const practiceTitle = 'Protect the minimum active roster';

async function checkDiagrams(reader, testInfo, view) {
  for (const [key, edge] of [
    ['rosterWriteSkew', 'commit Ben’s update'],
    ['rosterTeamGuard', 'new snapshot sees 1'],
  ]) {
    const diagram = reader.locator(`[data-course-diagram="${key}"]`).first();
    const scroll = diagram.getByRole('region', { name: /scrollable diagram/ });
    const artwork = scroll.getByRole('img');
    await expect(scroll).toHaveAttribute('tabindex', '0');
    await expect(artwork).toBeVisible();
    if (view === '375') {
      expect(await scroll.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
    }
    await diagram.getByRole('button', { name: 'Text view', exact: true }).focus();
    await reader.page().keyboard.press('Enter');
    await expect(scroll).toBeHidden();
    await expect(diagram.getByRole('listitem').filter({ hasText: edge })).toBeVisible();
    await diagram.getByRole('button', { name: 'Diagram', exact: true }).click();
    await diagram.getByRole('button', { name: 'Fit to panel' }).click();
    await artwork.screenshot({ path: testInfo.outputPath(`${key}-${view}.png`) });
  }
}

for (const width of [375, 1366]) {
  test(`write skew public course at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tech-blogs');
    await page.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(route);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByText('When to avoid:', { exact: true })).toHaveCount(3);
    const answers = page.locator('summary').filter({ hasText: /^Sample answer$/ });
    await expect(answers).toHaveCount(3);
    for (const answer of await answers.all()) {
      await answer.click();
      await expect(answer.locator('..').locator('p')).toBeVisible();
    }
    await expect(page.getByRole('link', { name: practiceTitle, exact: true }))
      .toHaveAttribute('href', '/build/practice/roster-coverage-floor');
    const demo = page.getByRole('region', { name: 'Interactive course demo', exact: true });
    const next = demo.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await expect(demo.getByText('Approved from count 2', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('Nobody active', { exact: true })).toBeVisible();
    await demo.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('1');
    await expect(demo.getByText('Waiting for lock', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('Count 1', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('Departure denied', { exact: true })).toBeVisible();
    await checkDiagrams(page.locator('main'), testInfo, String(width));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}

test('workspace reader reveals the retry answer and both roster diagrams', async ({ page }, testInfo) => {
  await gotoSeededApp(page, { activeTab: 'javaDigest', homeDemoSeen: true });
  await page.getByRole('button', { name: 'Tech Blogs', exact: true }).click();
  await page.getByText(title, { exact: true }).click();
  const reader = page.getByRole('dialog', { name: `${title} full lesson` });
  const chapter = reader.locator('article').filter({
    has: page.getByRole('heading', { name: '3. Retry the transaction from a fresh snapshot', exact: true }),
  });
  await expect(chapter.getByText(/static Action afterFailure/)).toBeVisible();
  await chapter.locator('summary').filter({ hasText: /^Sample answer$/ }).click();
  await expect(chapter.getByText(/The new transaction gets a fresh snapshot/)).toBeVisible();
  await expect(reader.getByRole('link', { name: practiceTitle, exact: true })).toBeVisible();
  await checkDiagrams(reader, testInfo, 'workspace');
  await reader.getByRole('button', { name: 'Close lesson reader' }).click();
  await expect(reader).toHaveCount(0);
});
