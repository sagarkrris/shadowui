import Image from 'next/image';
import Link from 'next/link';
import ReaderLayout from '../../../components/reader/ReaderLayout';
import {
  SPRING_CAPSTONE, SPRING_PATH_LESSONS, SPRING_PATH_TITLE, SPRING_ZERO_TO_HERO_MODULES,
  springPathLessonHref,
} from '../../../lib/springZeroToHero.mjs';
import reader from '../../../styles/Reader.module.css';
import styles from '../../../styles/SpringCourse.module.css';

const description = 'Learn Spring Framework and Spring Boot by building an Orders API for an Indian stationery shop, from your first Java test to production diagnosis.';

export default function SpringLearningPath() {
  return <ReaderLayout title={SPRING_PATH_TITLE} description={description}>
    <p className={reader.guideBreadcrumb}><Link href="/learn#courses">Learning catalog</Link></p>
    <header className={styles.intro}>
      <div>
        <h1>{SPRING_PATH_TITLE}</h1>
        <p className={reader.lead}>{description}</p>
        <p>{SPRING_ZERO_TO_HERO_MODULES.length} modules · {SPRING_PATH_LESSONS.length} lessons · one Orders API</p>
        <div className={reader.actions}>
          <Link className={reader.button} href={springPathLessonHref(SPRING_PATH_LESSONS[0].id)}>Start the first lesson</Link>
          <Link href={SPRING_CAPSTONE}>Open the Orders API project</Link>
        </div>
      </div>
      <figure className={styles.photo}>
        <Image src="/spring-course/pune-stationery.webp" width={1200} height={675} sizes="(max-width: 720px) 100vw, 44vw"
          alt="Shopkeeper checking notebooks beside a laptop at a stationery shop" loading="eager" unoptimized />
        <figcaption>Illustrative photo of the Pune shop in our Orders API case study.</figcaption>
      </figure>
    </header>
    <section aria-labelledby="start">
      <h2 id="start">Before you start</h2>
      <p>You can begin without Spring experience. The on-ramp helps you check Java 21, Maven and basic HTTP. If Java syntax is still new, start with the <Link href="/learn/java">Java foundations course</Link> and return when you can read a class and run a test.</p>
      <p>Use the downloadable Orders API for the commands in the lessons. The pinned Spring Boot 4.0.0 baseline uses an in-memory H2 database, and the lab runs on your computer. Design exercises identify the extra work a shared deployment would need.</p>
    </section>
    <nav aria-labelledby="curriculum">
      <h2 id="curriculum">Course roadmap</h2>
      <div className={reader.grid}>
        {SPRING_ZERO_TO_HERO_MODULES.map((module, index) => <section key={module.id} id={module.id} className={reader.card} aria-labelledby={`${module.id}-title`}>
          <h3 id={`${module.id}-title`}>{index + 1}. {module.title}</h3>
          <p>{module.checkpoint}</p>
          <ol className={styles.lessonList}>
            {module.lessons.map(lesson => <li key={lesson.id}>
              <Link prefetch={false} href={springPathLessonHref(lesson.id)}>{lesson.title}</Link>
              <span>{lesson.level}</span>
            </li>)}
          </ol>
        </section>)}
      </div>
    </nav>
    <section aria-labelledby="complete" className={reader.featuredGuide}>
      <h2 id="complete">Complete the Orders API</h2>
      <p>Run a packaged build, place an authenticated order, reproduce a rollback, and show that competing requests can reserve only the available stock. Explain your evidence and choices in the final practice interview.</p>
      <p><Link href={SPRING_CAPSTONE + '#acceptance'}>See the completion criteria</Link></p>
      <p><Link href="/learn/commerce-platform">Continue to the corporate commerce platform project</Link></p>
    </section>
  </ReaderLayout>;
}
