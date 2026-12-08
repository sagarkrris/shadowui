import { expect, test } from '@playwright/test';
import { gotoSeededApp } from './helpers/app.js';

const title = 'Read Your Writes with Version Floors in Java';
const route = '/tech-blogs/java-read-your-writes';
const practice = 'Check a profile read against its version floor';

async function checkDiagrams(reader, testInfo, view) {
  for (const [key, edge] of [
    ['profileReadFloor', 'floor unmet or deadline'],
    ['profileTombstone', 'reject older snapshot'],
  ]) {
    const diagram = reader.locator(`[data-course-diagram="${key}"]`).first();
    const scroll = diagram.getByRole('region', { name: /scrollable diagram/ });
    await expect(scroll).toHaveAttribute('tabindex', '0');
    await expect(scroll.getByRole('img')).toBeVisible();
    if (view === '375') {
      expect(await scroll.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
    }
    await diagram.getByRole('button', { name: 'Text view', exact: true }).focus();
    await reader.page().keyboard.press('Enter');
    await expect(scroll).toBeHidden();
    await expect(diagram.getByRole('listitem').filter({ hasText: edge })).toBeVisible();
    await diagram.getByRole('button', { name: 'Diagram', exact: true }).click();
    await diagram.getByRole('button', { name: 'Fit to panel' }).click();
    await scroll.getByRole('img').screenshot({ path: testInfo.outputPath(`${key}-${view}.png`) });
  }
}

for (const width of [375, 1366]) {
  test(`read-your-writes public course at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tech-blogs');
    await page.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(route);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByText('When to avoid:', { exact: true })).toHaveCount(4);
    const answers = page.locator('summary').filter({ hasText: /^Sample answer$/ });
    await expect(answers).toHaveCount(4);
    for (const answer of await answers.all()) {
      await answer.click();
      await expect(answer.locator('..').locator('p')).toBeVisible();
    }
    await expect(page.getByRole('link', { name: practice, exact: true }))
      .toHaveAttribute('href', '/build/practice/profile-read-floor');
    const demo = page.getByRole('region', { name: 'Interactive course demo', exact: true });
    const next = demo.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await expect(demo.getByText('Read pending', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('Show Cedar Studio', { exact: true })).toBeVisible();
    await demo.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('1');
    await next.click();
    await next.click();
    await expect(demo.getByText('Temporarily unavailable', { exact: true })).toBeVisible();
    await checkDiagrams(page.locator('main'), testInfo, String(width));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}

test('workspace reader opens the versioned deletion example and answer', async ({ page }, testInfo) => {
  await gotoSeededApp(page, { activeTab: 'javaDigest', homeDemoSeen: true });
  await page.getByRole('button', { name: 'Tech Blogs', exact: true }).click();
  await page.getByText(title, { exact: true }).click();
  const reader = page.getByRole('dialog', { name: `${title} full lesson` });
  const chapter = reader.locator('article').filter({
    has: page.getByRole('heading', { name: '4. Preserve deletion evidence during replay', exact: true }),
  });
  await expect(chapter.getByText(/Conflicting snapshots at the same revision/)).toBeVisible();
  await chapter.locator('summary').filter({ hasText: /^Sample answer$/ }).click();
  await expect(chapter.getByText(/retained deletion at revision 9 can prove absence/)).toBeVisible();
  await expect(reader.getByRole('link', { name: practice, exact: true })).toBeVisible();
  await checkDiagrams(reader, testInfo, 'workspace');
  await reader.getByRole('button', { name: 'Close lesson reader' }).click();
  await expect(reader).toHaveCount(0);
});
