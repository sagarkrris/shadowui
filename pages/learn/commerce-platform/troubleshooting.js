import Link from 'next/link';
import ReaderLayout from '../../../components/reader/ReaderLayout';
import { COMMERCE_PROJECT_PATH } from '../../../lib/commerceProject.mjs';
import { COMMERCE_DATA_INCIDENTS } from '../../../lib/commerceProjectDataIncidents.mjs';
import { COMMERCE_MESSAGING_INCIDENTS } from '../../../lib/commerceProjectMessagingIncidents.mjs';
import { COMMERCE_SETUP_INCIDENTS } from '../../../lib/commerceProjectSetupIncidents.mjs';
import reader from '../../../styles/Reader.module.css';
import styles from '../../../styles/CommerceProject.module.css';

const groups = [
  { id: 'startup', title: 'Build, startup and HTTP', incidents: COMMERCE_SETUP_INCIDENTS },
  { id: 'database', title: 'Transactions and persistence', incidents: COMMERCE_DATA_INCIDENTS },
  { id: 'messages', title: 'Kafka, RabbitMQ and recovery', incidents: COMMERCE_MESSAGING_INCIDENTS },
];

const description = 'Diagnose build failures, API errors, PostgreSQL and Hibernate problems, and delayed or repeated messages in the commerce microservices project.';

export default function CommerceTroubleshooting() {
  return <ReaderLayout title="Troubleshoot the Commerce Platform" description={description}>
    <p className={reader.guideBreadcrumb}><Link href={COMMERCE_PROJECT_PATH}>Commerce project course</Link></p>
    <h1>Troubleshoot the Commerce Platform</h1>
    <p className={reader.lead}>{description}</p>
    <div className={reader.featuredGuide}>
      <h2>Start with one failing request</h2>
      <ol>
        <li><strong>Observe.</strong> Record the exact command or request, order ID, expected outcome, and observed error. Preserve the first causal exception and keep secrets out of the record.</li>
        <li><strong>Locate the boundary.</strong> Ask whether the failure happened before startup, before acceptance, after a database commit, or during delivery. Read the state owned by that service.</li>
        <li><strong>Change one thing.</strong> Pick the smallest fix that matches the evidence. Compare the same input before and after the change.</li>
        <li><strong>Prove recovery.</strong> Repeat the failed case. Check the HTTP outcome and the durable row, acknowledgement, or log that proves the effect. Then exercise a neighboring failure.</li>
      </ol>
      <p>Cases marked as lab reproductions can be exercised on a disposable local stack. Representative cases show what you would investigate in an extended implementation.</p>
    </div>
    <nav className={styles.contents} aria-label="Troubleshooting cases">
      {groups.map(group => <section key={group.id} aria-labelledby={group.id + '-contents'}>
        <h2 id={group.id + '-contents'}>{group.title}</h2>
        <ul>{group.incidents.map(incident => <li key={incident.id}><a href={'#' + incident.id}>{incident.title}</a></li>)}</ul>
      </section>)}
    </nav>
    {groups.map(group => <section key={group.id} aria-labelledby={group.id + '-incidents'}>
      <h2 id={group.id + '-incidents'}>{group.title}</h2>
      {group.incidents.map(incident => <article key={incident.id} id={incident.id} className={styles.module} aria-labelledby={incident.id + '-title'}>
        <h3 id={incident.id + '-title'}>{incident.title}</h3>
        <pre className={reader.code}><code>{incident.symptom}</code></pre>
        <p>{incident.context}</p>
        <h4>How to investigate</h4>
        <ol>{incident.approach.map(step => <li key={step}>{step}</li>)}</ol>
        <h4>How to fix it</h4>
        <p>{incident.fix}</p>
        <h4>How to verify the fix</h4>
        <p>{incident.verification}</p>
        <p><a href={incident.source.href}>{incident.source.label}</a></p>
      </article>)}
    </section>)}
    <nav aria-label="Continue the project">
      <p><Link href={COMMERCE_PROJECT_PATH + '#debug-implementation'}>Return to the debugging assignment</Link></p>
    </nav>
  </ReaderLayout>;
}
