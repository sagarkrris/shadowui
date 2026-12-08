import { test, expect } from '@playwright/test';
import { JAVA_CURATED_TUTORIAL_CATALOG as course, slugifyJavaTutorial } from '../lib/javaDigest.mjs';
import { getJavaCurriculumGroups } from '../lib/javaCurriculum.mjs';

for (const group of getJavaCurriculumGroups(course)) test(`Java chapter navigation follows roadmap: ${group.title}`, async ({ page }) => {
  test.setTimeout(120000);
  for (const lesson of group.steps) {
    await page.goto(`/java/tutorial/${slugifyJavaTutorial(lesson.title)}`);
    await expect(page.getByRole('heading', { level: 1, name: lesson.title, exact: true })).toBeVisible();
    const footer = page.locator('article > footer');
    const previous = course[lesson.chapterNumber - 2];
    const next = course[lesson.chapterNumber];
    const answer = page.locator('#interview-answer');
    await expect(answer.getByRole('heading', { name: 'Interview answer', exact: true })).toBeVisible();
    await expect(answer.locator('p')).toHaveText(lesson.interviewAnswer.split('\n\n'));
    const sectionTargets = await page.getByRole('navigation', { name: 'On this page' }).locator('a').evaluateAll(links =>
      links.filter(link => !document.getElementById(link.hash.slice(1))).map(link => link.hash));
    expect(sectionTargets, lesson.title).toEqual([]);
    await expect(footer.locator('a')).toHaveCount(Number(!!previous) + Number(!!next));
    if (previous) await expect(footer.getByRole('link', { name: `← ${previous.title}`, exact: true })).toHaveAttribute('href', `/java/tutorial/${slugifyJavaTutorial(previous.title)}`);
    if (next) await expect(footer.getByRole('link', { name: `${next.title} →`, exact: true })).toHaveAttribute('href', `/java/tutorial/${slugifyJavaTutorial(next.title)}`);
    if (lesson.likelyFollowUps) {
      for (const [question, answer] of lesson.likelyFollowUps) {
        await expect(page.locator('#interview-follow-up dt').filter({ hasText: question })).toBeVisible();
        await expect(page.locator('#interview-follow-up dd').filter({ hasText: answer })).toBeVisible();
      }
    } else {
      const followUp = page.locator('#interview-follow-up');
      const question = await followUp.locator('dt').textContent();
      const answer = await followUp.locator('dd').textContent();
      expect(`${question} ${answer}`).toBe(lesson.followUp);
      if (lesson.title === 'Wildcards and PECS') {
        expect(question).toBe('Can I add an Integer to List<? extends Number>?');
        expect(answer).toMatch(/^No: the actual list might be List<Double>/);
      }
    }
    await expect(page.locator('#diagram figure').first()).toBeAttached();
    const solution = page.locator('#retention-exercise details');
    await expect(solution.locator('p')).not.toBeVisible();
    await solution.locator('summary').click();
    await expect(solution.locator('p')).toHaveText(lesson.solution);
  }
});

for (const width of [375, 1366]) test(`beginner source, diagram and next link work at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/java/tutorial/generics');
  await expect(page.locator('#example')).toContainText('public class LessonExample');
  await expect(page.locator('#example')).toContainText('Box<String>');
  await expect(page.getByText('javac -d out LessonExample.java', { exact: true })).toBeVisible();
  await page.locator('#diagram').scrollIntoViewIfNeeded();
  await expect(page.locator('#diagram figure').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath(`java-generics-${width}.png`) });
  expect(await page.locator('article').evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true);
  await page.locator('article > footer').getByRole('link', { name: 'Wildcards and PECS →', exact: true }).click();
  await expect(page).toHaveURL(/wildcards-and-pecs$/);
});

test('roadmap renders the same complete order and retains historical progress', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('interviewiq.javaRoadmapProgress.v1', JSON.stringify(['catalog-33', 'catalog-103'])));
  await page.goto('/java/roadmap');
  const checklist = page.getByRole('region', { name: 'Complete chapter checklist' });
  await expect(checklist).toContainText(`2 of ${course.length} chapters complete`);
  const links = await checklist.locator('ol a').evaluateAll(elements => elements.map(element => element.getAttribute('href')));
  expect(links).toEqual(course.map(lesson => `/java/tutorial/${slugifyJavaTutorial(lesson.title)}`));
  for (const label of ['Generics complete', 'Java Memory Management complete']) await expect(checklist.getByRole('checkbox', { name: label, exact: true, includeHidden: true })).toBeChecked();
});

for (const width of [375, 1366]) test(`chapter checklist and references fit at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/java/tutorial/');
  await expect(page).toHaveURL(/\/java\/roadmap#chapter-checklist$/);
  const checklist = page.getByRole('region', { name: 'Complete chapter checklist' });
  const group = checklist.locator('details').first();
  await group.locator('summary').press('Space');
  const chapter = group.getByRole('link', { name: course[0].title, exact: true });
  const checkbox = group.getByRole('checkbox', { name: `${course[0].title} complete`, exact: true });
  await checkbox.press('Space');
  await expect(checkbox).toBeChecked();
  await expect(checklist.getByRole('progressbar')).toHaveAttribute('value', '1');
  expect(await group.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await group.screenshot({ path: test.info().outputPath(`chapter-checklist-${width}.png`) });
  await chapter.click();
  const contents = page.getByRole('navigation', { name: 'On this page' });
  await contents.locator('summary').press('Space');
  await contents.getByRole('link', { name: 'References and version context' }).click();
  await expect(page).toHaveURL(/#references-and-version-context$/);
  const references = page.getByRole('region', { name: 'Authoritative references' });
  await expect(references.getByRole('link')).toHaveCount(course[0].references.length);
  for (const ref of course[0].references) {
    await expect(references.getByRole('link', { name: ref.title, exact: true })).toHaveAttribute('href', ref.url);
  }
  await expect(references.getByRole('button', { name: 'Share References and version context' })).toBeVisible();
  expect(await references.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await references.screenshot({ path: test.info().outputPath(`chapter-references-${width}.png`) });
});

test('the Java section destinations resolve and every chapter is discoverable', async ({ page, request }) => {
  await page.goto('/java/tutorial/jdk-vs-jre-vs-jvm');
  const sections = page.getByRole('navigation', { name: 'Java sections' });
  const sectionLinks = await sections.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(sectionLinks).toHaveLength(7);
  for (const href of sectionLinks) {
    expect((await request.get(href)).status(), href).toBe(200);
  }
  const sidebar = page.getByRole('navigation', { name: 'Java tutorial chapters' });
  expect(await sidebar.locator('li a').evaluateAll(links => links.map(link => link.getAttribute('href'))))
    .toEqual(course.map(lesson => `/java/tutorial/${slugifyJavaTutorial(lesson.title)}`));
  await expect(sidebar.getByRole('link', { name: 'JDK vs JRE vs JVM', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Layer' }) })).toBeVisible();
  const group = sidebar.locator('summary').filter({ hasText: /^Testing and problem solving$/ });
  await group.press('Space');
  await sidebar.getByRole('link', { name: 'Binary search', exact: true }).click();
  await expect(page).toHaveURL(/\/binary-search$/);
  await expect(sidebar.getByRole('link', { name: 'Binary search', exact: true })).toHaveAttribute('aria-current', 'page');
});
