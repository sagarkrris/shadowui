import { test, expect } from '@playwright/test';
import { COMMERCE_PROJECT_MODULES, COMMERCE_PROJECT_PATH, COMMERCE_PROJECT_TITLE } from '../lib/commerceProject.mjs';
import { COMMERCE_TROUBLESHOOTING_PATH } from '../lib/commerceProjectDebugging.mjs';

test('the project course teaches requirements to handover and exposes the runnable artifacts', async ({ page, request }) => {
  await page.goto('/learn#courses');
  await page.getByRole('link', { name: COMMERCE_PROJECT_TITLE, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(COMMERCE_PROJECT_PATH + '$'));
  await expect.poll(() => page.getByAltText(/two warehouse staff/i).evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  const modules = page.getByRole('navigation', { name: 'Project course modules' });
  await expect(modules.getByRole('link')).toHaveCount(COMMERCE_PROJECT_MODULES.length);
  await modules.getByRole('link', { name: COMMERCE_PROJECT_MODULES[1].title }).click();
  await expect(page).toHaveURL(/#nonfunctional-requirements$/);
  const nfr = page.getByRole('region', { name: COMMERCE_PROJECT_MODULES[1].title });
  await expect(nfr.getByRole('heading', { name: 'Worked example' })).toBeVisible();
  const followUp = nfr.getByText(/Advanced follow-up/);
  await followUp.focus();
  await page.keyboard.press('Enter');
  await expect(nfr.getByText(COMMERCE_PROJECT_MODULES[1].followUp.answer, { exact: true })).toBeVisible();
  await nfr.getByRole('checkbox', { name: 'I completed this lesson and its self-check' }).check();
  await page.reload();
  await expect(nfr.getByRole('checkbox', { name: 'I completed this lesson and its self-check' })).toBeChecked();

  for (const name of ['Download checkout', 'Download fulfillment']) {
    const href = await page.getByRole('link', { name, exact: true }).getAttribute('href');
    const response = await request.get(href);
    expect(response.ok(), href).toBeTruthy();
    expect((await response.body()).subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  }
  const measure = await request.get('/commerce-project-tools/measure.py');
  expect(measure.ok()).toBeTruthy();
  expect(await measure.text()).toContain('def summarize(');
});

test('architecture and state explanations fit the mobile reader', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(COMMERCE_PROJECT_PATH + '#architecture-title');
  const design = page.getByRole('region', { name: 'High-level design' });
  await expect(design.getByText(/Hibernate before acknowledging/)).toBeVisible();
  await expect(design.getByText('RESERVING → PAYING → COMPENSATING → CANCELLED')).toBeVisible();
  await expect.poll(() => design.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('the troubleshooting guide opens concrete cases with diagnostic and verification steps', async ({ page }) => {
  await page.goto(COMMERCE_PROJECT_PATH);
  await page.getByRole('link', { name: 'Browse implementation errors and recovery steps' }).click();
  await expect(page).toHaveURL(new RegExp(COMMERCE_TROUBLESHOOTING_PATH + '$'));
  const contents = page.getByRole('navigation', { name: 'Troubleshooting cases' });
  const firstCase = contents.getByRole('link').first();
  const firstTitle = await firstCase.textContent();
  const firstHref = await firstCase.getAttribute('href');
  await firstCase.click();
  await expect(page).toHaveURL(new RegExp(firstHref + '$'));
  const article = page.getByRole('article', { name: firstTitle, exact: true });
  await expect(article.getByRole('heading', { name: 'How to investigate' })).toBeVisible();
  await expect(article.getByRole('listitem')).toHaveCount(3);
  await expect(article.getByRole('heading', { name: 'How to verify the fix' })).toBeVisible();
  await page.getByRole('link', { name: 'Return to the debugging assignment' }).click();
  await expect(page).toHaveURL(/#debug-implementation$/);
});
