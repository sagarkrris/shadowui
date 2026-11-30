import { test, expect } from '@playwright/test';
import { SPRING_PATH, SPRING_PATH_LESSONS, SPRING_PATH_TITLE, springPathLessonHref } from '../lib/springZeroToHero.mjs';

test('the Spring roadmap opens its first lesson and records progress after an advanced follow-up', async ({ page }) => {
  await page.goto('/learn#courses');
  await page.getByRole('link', { name: SPRING_PATH_TITLE, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(SPRING_PATH + '$'));
  await expect(page.getByRole('navigation', { name: 'Course roadmap' }).getByRole('link')).toHaveCount(SPRING_PATH_LESSONS.length);
  await expect.poll(() => page.getByAltText(/shopkeeper checking notebooks/i).evaluate(image => image.naturalWidth)).toBeGreaterThan(0);

  const first = SPRING_PATH_LESSONS[0];
  const second = SPRING_PATH_LESSONS[1];
  await page.getByRole('link', { name: 'Start the first lesson' }).click();
  await expect(page.getByRole('heading', { name: first.title, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Worked example' }).getByRole('paragraph')).toHaveCount(2);
  await page.getByText('Read the relevant Orders API code', { exact: true }).click();
  await expect(page.getByText(/OrderService\(OrderStore store, OrderPolicy policy, Clock clock\)/)).toBeVisible();
  const advanced = page.getByText('Advanced follow-up · ' + first.followUp.question, { exact: true });
  const advancedAnswer = page.getByText(first.followUp.answer, { exact: true });
  await expect(advancedAnswer).toBeHidden();
  await advanced.focus();
  await page.keyboard.press('Enter');
  await expect(advancedAnswer).toBeVisible();
  await page.getByRole('checkbox', { name: 'I completed this lesson and its self-check' }).check();
  await expect(page.getByRole('link', { name: /Practise this lesson with Tech Buddy/ })).toHaveAttribute('href',
    new RegExp('lessonHref=' + encodeURIComponent(springPathLessonHref(first.id))));
  await page.getByRole('navigation', { name: 'Lesson navigation' }).getByRole('link', { name: second.title + ' →' }).click();
  await expect(page.getByRole('heading', { name: second.title, exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Lesson navigation' }).getByRole('link', { name: '← ' + first.title }).click();
  await expect(page.getByRole('checkbox', { name: 'I completed this lesson and its self-check' })).toBeChecked();
});

test('the mobile final lesson shows its flow and leads to a downloadable capstone', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(springPathLessonHref('final-interview'));
  const diagram = page.getByRole('list', { name: 'What happens step by step' });
  await expect(diagram.getByRole('listitem')).toHaveCount(3);
  await expect.poll(() => diagram.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  const photo = page.getByAltText(/customer unpacks two notebooks/i);
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('link', { name: /Finish the Orders API capstone/ }).click();
  await expect(page).toHaveURL(/spring\/capstone#acceptance$/);
  await expect(page.getByRole('heading', { name: 'Capstone acceptance criteria' })).toBeVisible();
  const download = page.getByRole('link', { name: 'Download the Orders API project' });
  const archive = await request.get(await download.getAttribute('href'));
  expect(archive.ok()).toBeTruthy();
  expect((await archive.body()).subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
});

test('every Spring Zero to Hero lesson route is published and indexed in order', async ({ request }) => {
  const roadmap = await request.get(SPRING_PATH);
  const sitemap = await request.get('/sitemap.xml');
  expect(roadmap.ok()).toBeTruthy();
  expect(sitemap.ok()).toBeTruthy();
  const contents = await roadmap.text();
  const xml = await sitemap.text();
  let after = 0;
  for (const lesson of SPRING_PATH_LESSONS) {
    const href = springPathLessonHref(lesson.id);
    const position = contents.indexOf(`href="${href}"`, after);
    expect(position, lesson.title).toBeGreaterThanOrEqual(after);
    after = position + href.length;
    expect(xml).toContain(href + '</loc>');
  }
  const responses = await Promise.all(SPRING_PATH_LESSONS.map(({ id }) => request.get(springPathLessonHref(id))));
  expect(responses.filter(response => !response.ok()).map(response => response.url())).toEqual([]);
});
