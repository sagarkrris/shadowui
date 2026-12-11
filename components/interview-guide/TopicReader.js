import { useState } from 'react';
import Link from 'next/link';
import ReaderLayout from '../reader/ReaderLayout';
import BookReader from '../reader/BookReader';
import { INTERVIEW_STAGES, INTERVIEW_TOPICS, SENIOR_PRACTICE_STAGE, interviewQuestionId, selectInterviewQuestions, selectSeniorInterviewQuestions, topicHref } from '../../lib/interviewTopics.mjs';
import styles from '../../styles/Reader.module.css';
import topicStyles from '../../styles/InterviewTopics.module.css';

function SeniorPracticeQuestion({ topicSlug, entry }) {
  const id = `${topicSlug}-senior-${entry.slug}`;
  return <section className={topicStyles.question} aria-labelledby={id}>
    <p className={styles.eyebrow}>{entry.group}</p>
    <h3 id={id}><a href={`#${id}`} aria-label={`Bookmark: ${entry.question}`}>#</a> {entry.question}</h3>
    <p><strong>Foundation:</strong> {entry.foundation}</p>
    <blockquote><p><strong>Say aloud:</strong> {entry.answer}</p></blockquote>
    <details>
      <summary>Mechanism, example and verification</summary>
      <p><strong>Mechanism:</strong> {entry.mechanism}</p>
      <p><strong>Example:</strong> {entry.example}</p>
      <p><strong>Trade-offs and failure modes:</strong> {entry.deepDive}</p>
      <p><strong>How to verify:</strong> {entry.verify}</p>
      <p><strong>Primary references:</strong></p>
      <ul>{entry.sources.map(([label, href]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
    </details>
    <details>
      <summary>Answered follow-up</summary>
      <h4>{entry.followUp.question}</h4>
      <p>{entry.followUp.answer}</p>
    </details>
  </section>;
}

export default function TopicReader({ topic, groups, legacy }) {
  const [stage, setStage] = useState('all');
  const [query, setQuery] = useState('');
  const [annotations, setAnnotations] = useState(false);
  const visible = selectInterviewQuestions(groups, { stage, query, annotations });
  const seniorCount = groups.reduce((count, group) => count + (group.seniorQuestions?.length ?? 0), 0);
  const seniorVisible = selectSeniorInterviewQuestions(groups, { stage, query, annotations });
  const hasAnnotations = groups.some(group => group.kind === 'annotation');
  const reset = () => { setStage('all'); setQuery(''); setAnnotations(false); };
  const index = INTERVIEW_TOPICS.findIndex(item => item.slug === topic.slug);
  const previous = INTERVIEW_TOPICS[index - 1] || null;
  const next = INTERVIEW_TOPICS[index + 1] || null;
  const questionLink = (groupIndex, questionIndex) => `#${interviewQuestionId(topic.slug, groupIndex, questionIndex)}`;
  function jumpToGroup(groupIndex) {
    reset();
    // Native hash navigation runs after the complete bank has been restored.
    requestAnimationFrame(() => document.getElementById(interviewQuestionId(topic.slug, groupIndex, 0))?.scrollIntoView());
  }
  return <ReaderLayout title={`${topic.title} interview questions`} description={topic.description}>
    <nav aria-label="Guide breadcrumb" className={styles.guideBreadcrumb}><Link href="/senior-java-interview">Senior Java interview guide</Link> / <Link href="/senior-java-interview/topics">Topics</Link> / {topic.title}</nav>
    <p className={styles.eyebrow}>TOPIC STUDY PATH · {topic.count} PRIMARY QUESTIONS</p>
    <h1>{topic.title} interview questions</h1>
    {['spring-framework', 'spring-boot'].includes(topic.slug) &&
      <p><Link href={`/learn/spring/${topic.slug}`}>Study the {topic.title} course and runnable labs</Link></p>}
    {topic.slug === 'hibernate' &&
      <p><Link href="/learn/hibernate">Study the Hibernate course and runnable labs</Link></p>}
    {topic.slug === 'micronaut' &&
      <p><Link href="/learn/micronaut">Study the Java and Micronaut course and runnable labs</Link></p>}
    {topic.slug === 'java' && <>
      <p><Link href="/learn/java">Study Core and Advanced Java with runnable labs</Link></p>
      <p><Link href="/tech-blogs/java-rag-codex-lab">Build a Java RAG feature and review it with Codex</Link></p>
    </>}
    <p className={styles.lead}>{topic.description}</p>
    <p className={styles.small}>{topic.baseline} These are conceptual answers and verification scenarios. Runnable examples remain in the linked guide; no live framework, database or cloud test is implied.</p>
    <section id="coverage" aria-labelledby="coverage-title">
      <h2 id="coverage-title">Coverage and reading order</h2>
      <p>Start with the foundation question for each subject, then revisit it at later stages. Every primary question has a direct answer, two answered follow-ups, internals, a trade-off and a verification prompt.</p>
      {seniorCount > 0 && <p><a href="#senior-practice" onClick={() => {
        setStage(SENIOR_PRACTICE_STAGE);
        setQuery('');
        setAnnotations(false);
        requestAnimationFrame(() => document.getElementById('senior-practice')?.scrollIntoView());
      }}>Senior practice ({seniorCount} production scenarios)</a></p>}
      <ul className={topicStyles.coverage}>{groups.map((group, groupIndex) => <li key={group.title}><a href={questionLink(groupIndex, 0)} onClick={() => jumpToGroup(groupIndex)}>{group.title}</a></li>)}</ul>
    </section>
    <section className={topicStyles.filters} aria-label="Question filters">
      <label htmlFor="topic-question-search">Search questions and answers<input id="topic-question-search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${topic.title}…`} type="search" /></label>
      <label htmlFor="topic-stage">Learning stage<select id="topic-stage" aria-label="Learning stage" value={stage} onChange={event => setStage(event.target.value)}><option value="all">All stages</option>{INTERVIEW_STAGES.map(level => <option key={level.id} value={level.id}>{level.title}</option>)}{seniorCount > 0 && <option value={SENIOR_PRACTICE_STAGE}>Senior practice</option>}</select></label>
      {hasAnnotations && <label className={topicStyles.checkbox}><input type="checkbox" checked={annotations} onChange={event => setAnnotations(event.target.checked)} />Annotation internals only</label>}
      <button type="button" onClick={reset}>Reset filters</button>
    </section>
    <p role="status" aria-live="polite">
      {stage !== SENIOR_PRACTICE_STAGE && <>{visible.length} of {topic.count} primary questions shown</>}
      {seniorCount > 0 && (stage === 'all' || stage === SENIOR_PRACTICE_STAGE) && <>
        {stage === 'all' && ' · '}{seniorVisible.length} of {seniorCount} senior scenarios shown
      </>}
    </p>
    {visible.length === 0 && seniorVisible.length === 0 && <p>No matching questions. Change the search or reset the filters to return to the full topic.</p>}
    <BookReader key={topic.slug} storageId={`interview-topic-${topic.slug}`} title={`${topic.title} questions`} contentsHref="/senior-java-interview/topics">
      <article className={styles.guideArticle} aria-label={`${topic.title} question bank`}>
        {INTERVIEW_STAGES.map(level => {
          const items = visible.filter(item => item.stage === level.id);
          if (!items.length) return null;
          return <section key={level.id} aria-labelledby={`stage-${level.id}`}>
            <h2 id={`stage-${level.id}`}>{level.title}</h2><p>{level.description}</p>
            {items.map(({ groupIndex, questionIndex }) => {
              const group = groups[groupIndex];
              const entry = group.questions[questionIndex];
              const id = interviewQuestionId(topic.slug, groupIndex, questionIndex);
              const followUps = [1, 2].map(offset => group.questions[(questionIndex + offset) % group.questions.length]);
              return <section key={id} className={topicStyles.question} aria-labelledby={id} data-interview-question>
                <p className={styles.eyebrow}>{id.toUpperCase()} · {group.title}</p>
                <h3 id={id}><a href={`#${id}`} aria-label={`Bookmark ${id}`}>#</a> {entry.question}</h3>
                <p><strong>Tier 1 · Foundation:</strong> {group.questions[0].answer}</p>
                <blockquote><p><strong>{questionIndex === 0 ? 'Tier 2 · How it works:' : 'Tier 2 · Direct answer:'}</strong> {questionIndex === 0 ? group.mechanism : entry.answer}</p></blockquote>
                <details><summary>Tier 3 · Answered follow-ups</summary>{followUps.map(followUp => <div key={followUp.question}><h4>{followUp.question}</h4><p>{followUp.answer}</p></div>)}</details>
                <details><summary>Tier 4 · Deep dive and verification</summary>{entry.course && <p><Link href={entry.course}>Worked example and runnable checkpoint</Link>{entry.course.endsWith("#transactions") && <> · <Link href="/learn/spring/annotation-internals">Transaction annotation internals</Link></>}</p>}{questionIndex !== 0 && <p><strong>Internals:</strong> {group.mechanism}</p>}<p><strong>Trade-off:</strong> {group.tradeOff}</p><p><strong>How to verify:</strong> {group.verify}</p></details>
              </section>;
            })}
          </section>;
        })}
        {seniorVisible.length > 0 && <section aria-labelledby="senior-practice">
          <h2 id="senior-practice">Senior practice</h2>
          {seniorVisible.map(entry => <SeniorPracticeQuestion key={entry.slug} topicSlug={topic.slug} entry={entry} />)}
        </section>}
      </article>
    </BookReader>
    <section aria-labelledby="topic-sources"><h2 id="topic-sources">Primary references</h2><p>Baselines and source scope are explicit above. Check exact version defaults before applying an answer to a deployed system.</p><ul>{topic.sources.map(([label, href]) => <li key={href}><a href={href}>{label}</a></li>)}</ul></section>
    <details className={styles.guideNotes}><summary>Existing guide material by topic ({legacy.length} sections)</summary><p>Original explanations, numbered questions, code and bookmarks remain available at their source locations.</p><ul>{legacy.map(entry => <li key={entry.href}><Link href={entry.href}>{entry.title}</Link> <span className={styles.small}>· {entry.part}</span></li>)}</ul></details>
    <nav aria-label="Topic navigation" className={styles.guideChapterNav}>{previous ? <Link href={topicHref(previous.slug)}>← {previous.title}</Link> : <span>First topic</span>}<Link href="/senior-java-interview/topics">All topics</Link>{next ? <Link href={topicHref(next.slug)}>{next.title} →</Link> : <span>Last topic</span>}</nav>
  </ReaderLayout>;
}
