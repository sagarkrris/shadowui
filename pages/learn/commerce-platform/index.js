import Image from 'next/image';
import Link from 'next/link';
import LessonPractice from '../../../components/learning/LessonPractice';
import ReaderLayout from '../../../components/reader/ReaderLayout';
import {
  COMMERCE_PROJECT_MODULES, COMMERCE_PROJECT_PATH, COMMERCE_PROJECT_TITLE, commerceProjectProgressId,
} from '../../../lib/commerceProject.mjs';
import { COMMERCE_TROUBLESHOOTING_PATH } from '../../../lib/commerceProjectDebugging.mjs';
import reader from '../../../styles/Reader.module.css';
import styles from '../../../styles/CommerceProject.module.css';

const overview = 'Build a school stationery ordering platform from requirements and design through implementation, Docker delivery, and an incident review.';

const systemPaths = [
  ['Checkout client', 'Spring Boot Orders API', 'Own PostgreSQL database and durable outbox'],
  ['Outbox relays publish commands and replies to Kafka', 'Spring Boot Inventory and Payment process their own messages', 'Separate PostgreSQL databases with inboxes and outboxes'],
  ['Client submits a confirmed order ID', 'Micronaut checks Orders and publishes RabbitMQ work', 'Consumer commits fulfillment with Hibernate before acknowledging'],
];

const statePaths = [
  ['Reservation succeeds', 'RESERVING → PAYING → CONFIRMED', 'Payment approval becomes a terminal order. A client can now request fulfillment.'],
  ['Stock is unavailable', 'RESERVING → CANCELLED', 'Checkout ends without sending a payment command.'],
  ['Payment is declined', 'RESERVING → PAYING → COMPENSATING → CANCELLED', 'Checkout waits for Inventory to confirm release.'],
];

const tracks = [
  ['Java', '/learn/java', 'Use Java records and tests to make the state machine readable.'],
  ['Spring Framework and Spring Boot', '/learn/spring', 'Build the checkout API, transactions and scheduled outbox relay.'],
  ['Microservices', '/tech-blogs/microservices-design-patterns', 'Draw service ownership and recover a failed checkout.'],
  ['Kafka', '/tech-blogs/java-kafka-offset-commits', 'Trace command and reply replay across independent service databases.'],
  ['Micronaut', '/learn/micronaut', 'Expose and run the fulfillment handoff service.'],
  ['Hibernate', '/learn/hibernate', 'Map and query the fulfillment record from its own database.'],
  ['RabbitMQ', 'https://www.rabbitmq.com/docs/confirms', 'Deliver a packing work item and compare publisher confirms with consumer acknowledgements.'],
  ['Docker', 'https://docs.docker.com/compose/', 'Run and inspect the local stack with Docker Compose.'],
];

const launch = `# In the extracted checkout lab folder
docker compose config --quiet
docker compose up --build -d

# In the extracted fulfillment lab folder, after checkout starts
docker compose config --quiet
docker compose up --build -d`;

function paragraphs(body) {
  return body.split('\n\n').map(block => <p key={block}>{block}</p>);
}

function Architecture() {
  return <section aria-labelledby="architecture-title" className={styles.design}>
    <h2 id="architecture-title">High-level design</h2>
    <p>The checkout accepts a school’s request and returns its current status. Once the order is confirmed, the client makes a separate fulfillment request. Each service keeps its writes within its own database.</p>
    <figure className={styles.figure}>
      <figcaption>How a school order moves through the platform</figcaption>
      <ol className={styles.lanes}>
        {systemPaths.map(lane => <li key={lane[0]}><div role="group" aria-label={lane[0]}>
          {lane.map((step, index) => <div className={styles.node} key={step}>
            {index > 0 && <span aria-hidden="true" className={styles.arrow}>→</span>}
            {step}
          </div>)}
        </div></li>)}
      </ol>
    </figure>
    <h3>Low-level design</h3>
    <p>Orders owns these transitions. Read the current order through the Orders API. The fulfillment record lives in the fulfillment database and its acknowledgement does not change the checkout state.</p>
    <dl className={styles.states}>
      {statePaths.map(([name, state, explanation]) => <div key={name}>
        <dt>{name}</dt><dd><code>{state}</code></dd><dd>{explanation}</dd>
      </div>)}
    </dl>
  </section>;
}

export default function CommerceProject() {
  return <ReaderLayout title={COMMERCE_PROJECT_TITLE} description={overview}>
    <p className={reader.guideBreadcrumb}><Link href="/learn#courses">Learning catalog</Link></p>
    <header className={`${reader.hero} ${styles.intro}`}>
      <div>
        <h1>{COMMERCE_PROJECT_TITLE}</h1>
        <p className={reader.lead}>{overview}</p>
        <p>You’re on the team behind a Pune stationery supplier. Schools place orders before term starts. Your team must accept requests safely during the rush, reconcile late outcomes, and give warehouse staff one fulfillment record per confirmed order.</p>
        <div className={reader.actions}>
          <a className={reader.button} href={`#${COMMERCE_PROJECT_MODULES[0].id}`}>Start with the requirements</a>
          <a href="#local-stack">Download and run the project</a>
        </div>
      </div>
      <figure className={styles.photo}>
        <Image src="/commerce-project/warehouse.webp" width={1200} height={675} sizes="(max-width: 720px) 100vw, 44vw"
          alt="Two warehouse staff check small stationery cartons against a tablet" loading="eager" unoptimized />
        <figcaption>Illustrative photo of the warehouse in the stationery supplier case study.</figcaption>
      </figure>
    </header>
    <nav className={styles.contents} aria-label="Project course modules">
      <h2>Course modules</h2>
      <ol>{COMMERCE_PROJECT_MODULES.map(module => <li key={module.id}><a href={`#${module.id}`}>{module.title}</a></li>)}</ol>
    </nav>
    <p><Link href={COMMERCE_TROUBLESHOOTING_PATH}>Browse implementation errors and recovery steps</Link></p>
    <section aria-labelledby="technology-tracks">
      <h2 id="technology-tracks">Where each technology fits</h2>
      <div className={styles.trackGrid}>
        {tracks.map(([label, href, purpose]) => <article key={label} className={reader.card}>
          <h3>{href.startsWith('/') ? <Link href={href}>{label}</Link> : <a href={href}>{label}</a>}</h3>
          <p>{purpose}</p>
        </article>)}
      </div>
    </section>
    <Architecture />
    <section id="local-stack" className={reader.featuredGuide} aria-labelledby="local-stack-title">
      <h2 id="local-stack-title">Run the local reference stack</h2>
      <p>Use Docker Compose v2 with Java builds inside the containers. The first download runs checkout with Spring Boot, PostgreSQL, and Kafka. The second joins its Docker network and adds the Micronaut fulfillment service, RabbitMQ, and a fulfillment database. The two stacks use synthetic inventory and payment decisions. Use Python 3.9 or later for the optional measurement exercise.</p>
      <div className={reader.actions}>
        <a className={reader.button} href="/microservices-spring-lab.zip" download>Download checkout</a>
        <a className={reader.button} href="/commerce-fulfillment-lab.zip" download>Download fulfillment</a>
      </div>
      <pre className={reader.code}><code>{launch}</code></pre>
      <p>Use the walkthroughs for endpoints, expected outcomes, fault drills, and cleanup. Start with fresh lab stock when running the checkout verification script.</p>
      <ul>
        <li><a href="/microservices-spring-lab/README.md">Checkout runbook</a></li>
        <li><a href="/commerce-fulfillment-lab/README.md">Fulfillment runbook</a></li>
        <li><a href="/commerce-project-tools/measure.py" download>Download the checkout measurement tool</a></li>
      </ul>
      <p>Use a disposable lab stack for load and fault drills. The local sample provides evidence for the tested behaviors. The course’s proposed production targets require a representative environment and load.</p>
    </section>
    {COMMERCE_PROJECT_MODULES.map(module => <section key={module.id} id={module.id} className={styles.module} aria-labelledby={`${module.id}-title`}>
      <h2 id={`${module.id}-title`}>{module.title}</h2>
      {paragraphs(module.lesson)}
      <h3>Worked example</h3>
      {paragraphs(module.example)}
      <h3>Non-functional requirement</h3>
      {paragraphs(module.nfr)}
      <h3>Design decisions</h3>
      <ul>{module.decisions.map(decision => <li key={decision}>{decision}</li>)}</ul>
      <h3>Deliverable</h3>
      {paragraphs(module.deliverable)}
      <h3>How to verify your work</h3>
      {paragraphs(module.verification)}
      <h3>{module.question}</h3>
      <blockquote className={styles.answer}><p>{module.answer}</p></blockquote>
      <details className={styles.followUp}>
        <summary>Advanced follow-up · {module.followUp.question}</summary>
        <p>{module.followUp.answer}</p>
      </details>
      <p className={styles.related}>{module.related.map(({ label, href }) => href.startsWith('/')
        ? <Link key={href} href={href}>{label}</Link>
        : <a key={href} href={href}>{label}</a>)}</p>
      <LessonPractice id={commerceProjectProgressId(module.id)} title={module.title}
        lessonHref={COMMERCE_PROJECT_PATH + '#' + module.id} exercise={module.deliverable} question={module.followUp.question} />
    </section>)}
  </ReaderLayout>;
}
