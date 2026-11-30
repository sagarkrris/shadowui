import { expect, test } from '@playwright/test';
import { gotoSeededApp } from './helpers/app.js';

const title = 'Kafka Offset Commits in Java';
const route = '/tech-blogs/java-kafka-offset-commits';
const practice = 'Find the safe Kafka restart offset';
const practiceUrl = '/build/practice/kafka-offset-prefix';

async function inspectDiagram(reader, testInfo, key, edgeLabel, view) {
  const diagram = reader.locator(`[data-course-diagram="${key}"]`).first();
  const canvas = diagram.getByRole('region', { name: /scrollable diagram/ });
  await expect(canvas).toHaveAttribute('tabindex', '0');
  await expect(canvas.getByRole('img')).toBeVisible();
  if (view === '375') {
    expect(await canvas.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
  }
  await diagram.getByRole('button', { name: 'Text view', exact: true }).focus();
  await reader.page().keyboard.press('Enter');
  await expect(canvas).toBeHidden();
  await expect(diagram.getByRole('listitem').filter({ hasText: edgeLabel })).toBeVisible();
  await diagram.getByRole('button', { name: 'Diagram', exact: true }).click();
  await diagram.getByRole('button', { name: 'Fit to panel' }).click();
  await canvas.getByRole('img').screenshot({ path: testInfo.outputPath(`${key}-${view}.png`) });
}

for (const width of [375, 1366]) {
  test(`Kafka offset course and diagrams at ${width}px`, async ({ page }, testInfo) => {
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
    await expect(page.getByRole('link', { name: practice, exact: true })).toHaveAttribute('href', practiceUrl);

    const demo = page.getByRole('region', { name: 'Interactive course demo', exact: true });
    const next = demo.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await expect(demo.getByText('Start at 40', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('Start at 50 after commit', { exact: true })).toBeVisible();
    await demo.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('1');
    await next.click();
    await expect(demo.getByText('Outcome uncertain', { exact: true })).toBeVisible();
    await next.click();
    await expect(demo.getByText('No duplicate audit rows', { exact: true })).toBeVisible();

    await inspectDiagram(page.locator('main'), testInfo, 'kafkaOffsetPrefix', 'stop at the first unfinished scan', String(width));
    await inspectDiagram(page.locator('main'), testInfo, 'kafkaOffsetAssignment', 'token does not match', String(width));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  });
}

test('workspace reader opens Kafka examples, diagrams and replay answer', async ({ page }, testInfo) => {
  await gotoSeededApp(page, { activeTab: 'javaDigest', homeDemoSeen: true });
  await page.getByRole('button', { name: 'Tech Blogs', exact: true }).click();
  await page.getByText(title, { exact: true }).click();
  const reader = page.getByRole('dialog', { name: `${title} full lesson` });
  await expect(reader.getByText(/scans\.putIfAbsent\(delivery, scanId\)/)).toBeVisible();
  await expect(reader.getByRole('link', { name: practice, exact: true })).toHaveAttribute('href', practiceUrl);
  const replay = reader.locator('article').filter({
    has: page.getByRole('heading', { name: '4. Recover a commit timeout by making replay safe', exact: true }),
  });
  await replay.locator('summary').filter({ hasText: /^Sample answer$/ }).click();
  await expect(replay.getByText(/same identity and value prove/)).toBeVisible();
  await inspectDiagram(reader, testInfo, 'kafkaOffsetPrefix', 'stop at the first unfinished scan', 'workspace');
  await inspectDiagram(reader, testInfo, 'kafkaOffsetAssignment', 'token does not match', 'workspace');
  await reader.getByRole('button', { name: 'Close lesson reader' }).click();
  await expect(reader).toHaveCount(0);
});
