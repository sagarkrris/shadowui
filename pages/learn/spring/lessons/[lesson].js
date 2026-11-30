import Image from 'next/image';
import Link from 'next/link';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import LessonPractice from '../../../../components/learning/LessonPractice';
import ReaderLayout from '../../../../components/reader/ReaderLayout';
import {
  SPRING_CAPSTONE, SPRING_PATH, SPRING_PATH_LESSONS, SPRING_ZERO_TO_HERO_MODULES,
  springPathLessonHref, springPathProgressId,
} from '../../../../lib/springZeroToHero.mjs';
import reader from '../../../../styles/Reader.module.css';
import styles from '../../../../styles/SpringCourse.module.css';
import { SPRING_ORDER_EXAMPLES } from '../../../../lib/springOrderExamples.mjs';

function readExample(id) {
  const example = SPRING_ORDER_EXAMPLES[id];
  if (!example) return null;
  const [file, from, to] = example;
  const source = readFileSync(join(process.cwd(), 'public', 'spring-labs', file), 'utf8');
  const start = source.indexOf(from);
  const end = to ? source.indexOf(to, start + from.length) : source.length;
  if (start < 0 || end <= start) throw new Error(`Spring lesson ${id} has an invalid source excerpt in ${file}`);
  return { file, code: source.slice(start, end).trim() };
}

export function getStaticPaths() {
  return { paths: SPRING_PATH_LESSONS.map(({ id }) => ({ params: { lesson: id } })), fallback: false };
}

export function getStaticProps({ params }) {
  const index = SPRING_PATH_LESSONS.findIndex(({ id }) => id === params.lesson);
  if (index < 0) return { notFound: true };
  const lesson = SPRING_PATH_LESSONS[index];
  const courseModule = SPRING_ZERO_TO_HERO_MODULES.find(item => item.lessons.includes(lesson));
  const previous = SPRING_PATH_LESSONS[index - 1];
  const next = SPRING_PATH_LESSONS[index + 1];
  return {
    props: {
      lesson, example: readExample(lesson.id), courseModule: { id: courseModule.id, title: courseModule.title }, index: index + 1,
      total: SPRING_PATH_LESSONS.length,
      previous: previous ? { title: previous.title, href: springPathLessonHref(previous.id) } : null,
      next: next ? { title: next.title, href: springPathLessonHref(next.id) } : null,
    },
  };
}

export default function SpringPathLesson({ lesson, example, courseModule, index, total, previous, next }) {
  return <ReaderLayout title={lesson.title} description={lesson.scenario}>
    <p className={reader.guideBreadcrumb}>
      <Link href={SPRING_PATH}>Spring Zero to Hero</Link> / <Link href={SPRING_PATH + '#' + courseModule.id}>{courseModule.title}</Link>
    </p>
    <article className={styles.lesson}>
      <header>
        <p className={reader.eyebrow}>{lesson.level} · Lesson {index} of {total}</p>
        <h1>{lesson.title}</h1>
        <p className={reader.lead}>{lesson.scenario}</p>
      </header>
      {lesson.id === 'final-interview' && <figure className={styles.photo}>
        <Image src="/spring-course/notebook-delivery.webp" width={1200} height={675} sizes="(max-width: 720px) 100vw, 710px"
          alt="Customer unpacks two notebooks from a parcel beside a phone" loading="eager" unoptimized />
        <figcaption>Illustrative photo of a customer receiving a stationery order.</figcaption>
      </figure>}
      <section aria-labelledby="mechanism">
        <h2 id="mechanism">How it works</h2>
        <p>{lesson.mechanism}</p>
        <figure className={styles.flow}>
          <figcaption id="flow-title">What happens step by step</figcaption>
          <ol role="list" aria-labelledby="flow-title" className={styles.flowSteps}>
            {lesson.steps.map(step => <li key={step}>{step}</li>)}
          </ol>
        </figure>
      </section>
      <section aria-labelledby="worked-example">
        <h2 id="worked-example">Worked example</h2>
        {lesson.workedExample.split('\n\n').map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </section>
      <section aria-labelledby="lab">
        <h2 id="lab">Try it in the Orders API</h2>
        <p><Link href={SPRING_CAPSTONE + '#setup'}>Set up the project files</Link> before running the command.</p>
        {example && <details className={styles.followUp}>
          <summary>Read the relevant Orders API code</summary>
          <p>Excerpt from <a href={`/spring-labs/${example.file}`}>{example.file.split('/').at(-1)}</a>.</p>
          <pre className={reader.code}><code>{example.code}</code></pre>
        </details>}
        <pre className={reader.code}><code>{lesson.lab.command}</code></pre>
        <p><strong>What to look for.</strong> {lesson.lab.expected}</p>
      </section>
      <section aria-labelledby="interview">
        <h2 id="interview">Interview practice</h2>
        <h3>{lesson.question}</h3>
        <blockquote className={styles.answer}><p>{lesson.answer}</p></blockquote>
        <details className={styles.followUp}>
          <summary>Advanced follow-up · {lesson.followUp.question}</summary>
          <p>{lesson.followUp.answer}</p>
        </details>
      </section>
      <p><a href={lesson.source.href}>{lesson.source.label}</a>{lesson.related && <> · <Link href={lesson.related.href}>{lesson.related.label}</Link></>}</p>
      <LessonPractice id={springPathProgressId(lesson.id)} title={lesson.title} lessonHref={springPathLessonHref(lesson.id)}
        exercise={lesson.lab.exercise} question={lesson.followUp.question} />
      <nav className={reader.guideChapterNav} aria-label="Lesson navigation">
        {previous && <Link href={previous.href} rel="prev">← {previous.title}</Link>}
        {next ? <Link href={next.href} rel="next">{next.title} →</Link> : <Link href={SPRING_CAPSTONE + '#acceptance'}>Finish the Orders API capstone →</Link>}
      </nav>
    </article>
  </ReaderLayout>;
}
