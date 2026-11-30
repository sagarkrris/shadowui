import { HUB_LABS } from "../lib/hubLabs.mjs";
import { DESIGN_PROBLEMS, designHref } from '../lib/designLibrary.mjs';
import { LEARNING_PATHS } from "../lib/learningHub.mjs";
import { SITE_URL } from "../lib/siteUrl.mjs";
import { WEEKLY_CHALLENGES } from "../lib/weeklyChallenges.mjs";
import { TINY_SYSTEMS } from "../lib/tinySystems.mjs";
import { BUILD_CHALLENGES } from "../lib/buildChallenges.mjs";
import { listTechBlogs } from "../lib/techBlogs.mjs";
import { SCENARIO_SEEDS } from "../lib/scenarioBank.mjs";
import { SYMPTOMS } from "../lib/engineeringSymptoms.mjs";
import { READING_SERIES } from "../lib/readerEditorial.mjs";
import { DETECTIVE_CASES } from "../lib/productionDetective.mjs";
import { PUBLIC_ARTICLES, PUBLIC_RESOURCES } from "../lib/publicContent.mjs";
import { JAVA_TUTORIAL_CATALOG, slugifyJavaTutorial } from "../lib/javaDigest.mjs";
import { PUBLIC_STACK_GUIDES } from "../lib/seoGuides.mjs";
import { PUBLIC_VERTICAL_LISTICLES } from "../lib/verticalContent.mjs";
import { ADVICE_FAILS_ARTICLES } from "../lib/adviceFails.mjs";
import { EXPLAIN_LOGS } from "../lib/explainThisLog.mjs";
import { SENIOR_JAVA_GUIDE_ITEMS } from "../lib/seniorJavaGuide.mjs";
import { SENIOR_JAVA_DAILY_SETS } from "../lib/seniorJavaDaily.mjs";
import { INTERVIEW_TOPICS, topicHref } from "../lib/interviewTopics.mjs";


import { SPRING_COURSES, springCourseHref } from '../lib/springCourses.mjs';
import { SPRING_PATH, SPRING_PATH_LESSONS, springPathLessonHref } from '../lib/springZeroToHero.mjs';
import { COMMERCE_PROJECT_PATH } from '../lib/commerceProject.mjs';
import { COMMERCE_TROUBLESHOOTING_PATH } from '../lib/commerceProjectDebugging.mjs';

export default function Sitemap() { return null; }

export function getServerSideProps({ res }) {
  const urls = [
    ...[SPRING_PATH, COMMERCE_PROJECT_PATH, COMMERCE_TROUBLESHOOTING_PATH, ...SPRING_PATH_LESSONS.map(({ id }) => springPathLessonHref(id))]
      .map(path => ({ loc: `${SITE_URL}${path}`, changefreq: 'monthly', priority: '0.8' })),
    ...['/hld', '/lld', ...DESIGN_PROBLEMS.map(designHref)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: 'monthly', priority: '0.8' })),
    ...["/learn", "/learn/ai-engineering", "/learn/hibernate", "/learn/hibernate/capstone", "/learn/micronaut", "/learn/micronaut/capstone", "/learn/java", "/learn/java/capstone", "/learn/spring/capstone", "/learn/spring/annotation-internals", ...SPRING_COURSES.map(({ id }) => springCourseHref(id)), "/labs", ...HUB_LABS.map(lab => `/labs/${lab.id}`), ...LEARNING_PATHS.filter(path => path.id !== "java-backend").map(path => `/learn/roadmaps/${path.id}`)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: "monthly", priority: "0.8" })),
    { loc: `${SITE_URL}/system-design/visual-guide`, changefreq: "monthly", priority: "0.8" },
    ...BUILD_CHALLENGES.map(c => ({ loc: `${SITE_URL}/build/practice/${c.id}`, changefreq: 'monthly', priority: '0.8' })),
    { loc: `${SITE_URL}/tech-blogs`, changefreq: "weekly", priority: "0.8" },
    ...listTechBlogs().map(blog => ({ loc: `${SITE_URL}/tech-blogs/${blog.id}`, changefreq: "monthly", priority: "0.8" })),
    ...["/build", ...TINY_SYSTEMS.map(project => `/build/${project.slug}`)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: "monthly", priority: "0.8" })),
    ...["/explore", "/learn/spring-transactions", "/weekly", ...WEEKLY_CHALLENGES.map(issue => `/weekly/${issue.slug}`)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: "weekly", priority: "0.8" })),
    ...SCENARIO_SEEDS.map(scenario => ({ loc: `${SITE_URL}/scenarios/${scenario.id}`, changefreq: "monthly", priority: "0.7" })),
    ...["/symptoms", ...SYMPTOMS.map(entry => `/symptoms/${entry.slug}`)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: "monthly", priority: "0.8" })),
    ...["/capabilities", "/diagnostic", "/progress", "/time-machine/database-decisions", "/build/java-dependency-injection", "/series", "/editorial", "/corrections", "/requests", "/digest", ...READING_SERIES.map(s => `/series/${s.slug}`)].map(path => ({ loc: `${SITE_URL}${path}`, changefreq: "weekly", priority: "0.7" })),
    { loc: `${SITE_URL}/detective`, changefreq: "weekly", priority: "0.9" },
    ...DETECTIVE_CASES.map(incident => ({ loc: `${SITE_URL}/detective/${incident.slug}`, changefreq: "monthly", priority: "0.8" })),
    { loc: `${SITE_URL}/advice-fails`, changefreq: "weekly", priority: "0.9" },
    ...ADVICE_FAILS_ARTICLES.map(article => ({ loc: `${SITE_URL}/advice-fails/${article.slug}`, changefreq: "monthly", priority: "0.85" })),
    { loc: `${SITE_URL}/explain-log`, changefreq: "weekly", priority: "0.9" },
    ...EXPLAIN_LOGS.map(item => ({ loc: `${SITE_URL}/explain-log/${item.slug}`, changefreq: "monthly", priority: "0.85" })),
    { loc: `${SITE_URL}/`, changefreq: "weekly", priority: "1.0" },
    { loc: `${SITE_URL}/java`, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/java/roadmap`, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/java/releases`, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/resources`, changefreq: "monthly", priority: "0.8" },
    ...PUBLIC_RESOURCES.map((resource) => ({ loc: `${SITE_URL}/resources/${resource.slug}`, changefreq: "monthly", priority: "0.7" })),
    ...PUBLIC_ARTICLES.map((article) => ({ loc: `${SITE_URL}/java/${article.slug}`, changefreq: "monthly", priority: "0.9" })),
    ...JAVA_TUTORIAL_CATALOG.map((tutorial) => ({ loc: `${SITE_URL}/java/tutorial/${slugifyJavaTutorial(tutorial.title)}`, changefreq: "monthly", priority: "0.7" })),
    { loc: `${SITE_URL}/guides`, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/senior-java-interview`, changefreq: "monthly", priority: "0.9" },
    { loc: `${SITE_URL}/senior-java-interview/code-comprehension`, changefreq: "monthly", priority: "0.8" },
    { loc: `${SITE_URL}/senior-java-interview/topics`, changefreq: "monthly", priority: "0.9" },
    ...INTERVIEW_TOPICS.map(topic => ({ loc: `${SITE_URL}${topicHref(topic.slug)}`, changefreq: "monthly", priority: "0.8" })),
    ...SENIOR_JAVA_GUIDE_ITEMS.map(item => ({ loc: `${SITE_URL}/senior-java-interview/${item.slug}`, changefreq: "monthly", priority: "0.7" })),
    { loc: `${SITE_URL}/senior-java-interview/daily`, changefreq: "daily", priority: "0.8" },
    ...SENIOR_JAVA_DAILY_SETS.map(set => ({ loc: `${SITE_URL}/senior-java-interview/daily/${set.slug}`, changefreq: "monthly", priority: "0.7" })),
    ...PUBLIC_STACK_GUIDES.map((guide) => ({ loc: `${SITE_URL}/guides/${guide.stack}/${guide.slug}`, changefreq: "monthly", priority: "0.85" })),
    ...PUBLIC_VERTICAL_LISTICLES.filter((item) => item.vertical !== "java").map((item) => ({ loc: `${SITE_URL}/${item.vertical}/${item.slug}`, changefreq: "monthly", priority: "0.9" })),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((url) => `<url><loc>${escapeXml(url.loc)}</loc><changefreq>${url.changefreq}</changefreq><priority>${url.priority}</priority></url>`).join("")}</urlset>`;
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.write(body);
  res.end();
  return { props: {} };
}

function escapeXml(value) { return String(value).replace(/[<>&'\"]/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", "\"": "&quot;" }[character])); }
