import { expect, test } from '@playwright/test';
import { gotoSeededApp } from './helpers/app.js';

const title = 'Java Event-Time Windows and Watermarks';
const route = '/tech-blogs/java-event-time-windows';
const practice = 'Close an event-time window at its cutoff';
const practiceUrl = '/build/practice/event-window-cutoff';

async function inspectCutoffDiagram(reader, testInfo, view) {
  const diagram = reader.locator('[data-course-diagram="eventTimeCutoff"]');
  const canvas = diagram.getByRole('region', { name: /scrollable diagram/ });
  await expect(canvas).toHaveAttribute('tabindex', '0');
  await expect(canvas.getByRole('img')).toBeVisible();
  await diagram.getByRole('button', { name: 'Text view', exact: true }).focus();
  await reader.page().keyboard.press('Enter');
  await expect(canvas).toBeHidden();
  await expect(diagram.getByRole('listitem').filter({ hasText: 'bucket stays closed' }))
    .toContainText('Later arrival');
  await diagram.getByRole('button', { name: 'Diagram', exact: true }).click();
  if (view === '375') {
    expect(await canvas.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
  }
  await diagram.getByRole('button', { name: 'Fit to panel' }).click();
  await canvas.getByRole('img').screenshot({ path: testInfo.outputPath(`event-time-cutoff-${view}.png`) });
}

for (const width of [375, 1366]) {
  test(`event-time windows public course at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tech-blogs');
    await page.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(route);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    const frontier = page.locator('[data-course-diagram="eventTimeFrontier"]').first();
    await frontier.getByRole('button', { name: 'Fit to panel' }).click();
    await frontier.getByRole('img').screenshot({ path: testInfo.outputPath(`event-time-frontier-${width}.png`) });
    await expect(page.getByText('When to avoid:', { exact: true })).toHaveCount(5);
    const answers = page.locator('summary').filter({ hasText: /^Sample answer$/ });
    await expect(answers).toHaveCount(5);
    for (const answer of await answers.all()) {
      await answer.click();
      await expect(answer.locator('..').locator('p')).toBeVisible();
    }
    await expect(page.getByRole('link', { name: practice, exact: true })).toHaveAttribute('href', practiceUrl);
    const demo = page.getByRole('region', { name: 'Interactive course demo', exact: true });
    await expect(demo.getByRole('heading', { name: 'Follow a slow parcel scanner' })).toBeVisible();
    await demo.getByRole('button', { name: 'Next', exact: true }).click();
    await demo.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(demo.getByText('Final count is 2', { exact: true })).toBeVisible();
    await demo.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('1');
    await demo.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(demo.getByText('Final count is 1', { exact: true })).toBeVisible();
    await inspectCutoffDiagram(page.locator('main'), testInfo, String(width));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}

test('workspace renders event-time Java examples, cutoff and recovery guidance', async ({ page }, testInfo) => {
  await gotoSeededApp(page, { activeTab: 'javaDigest', homeDemoSeen: true });
  await page.getByRole('button', { name: 'Tech Blogs', exact: true }).click();
  await page.getByText(title, { exact: true }).click();
  const reader = page.getByRole('dialog', { name: `${title} full lesson` });
  await expect(reader.getByText(/open\.pollFirstEntry\(\)/)).toBeVisible();
  await expect(reader.getByRole('link', { name: practice, exact: true })).toHaveAttribute('href', practiceUrl);
  const recovery = reader.locator('article').filter({
    has: page.getByRole('heading', { name: '5. Recover final output without adding it twice', exact: true }),
  });
  await recovery.locator('summary').filter({ hasText: /^Sample answer$/ }).click();
  await expect(recovery.getByText(/authoritative result/)).toBeVisible();
  await inspectCutoffDiagram(reader, testInfo, 'workspace');
  await reader.getByRole('button', { name: 'Close lesson reader' }).click();
  await expect(reader).toHaveCount(0);
});
