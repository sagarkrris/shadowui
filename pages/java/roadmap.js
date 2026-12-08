import { SITE_URL } from "../../lib/siteUrl.mjs";
import Head from "next/head";
import ReaderLayout from "../../components/reader/ReaderLayout";
import JavaBackendJourney from "../../components/reader/JavaBackendJourney";
import styles from "../../styles/Reader.module.css";
import javaStyles from "../../styles/JavaLearning.module.css";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { JAVA_CURATED_TUTORIAL_CATALOG, slugifyJavaTutorial } from "../../lib/javaDigest.mjs";
import { getJavaCurriculumGroups } from "../../lib/javaCurriculum.mjs";

const PROGRESS_KEY = "interviewiq.javaRoadmapProgress.v1";
function roadmapGroups() { return getJavaCurriculumGroups(JAVA_CURATED_TUTORIAL_CATALOG).map(group => ({ ...group, steps: group.steps.map(tutorial => ({ ...tutorial, step: tutorial.chapterNumber })) })); }

export default function JavaRoadmap() {
  const groups = useMemo(() => roadmapGroups(), []); const steps = useMemo(() => groups.flatMap((group) => group.steps), [groups]); const [completed, setCompleted] = useState([]); const [chapterReady, setChapterReady] = useState(false); const [chapterMessage, setChapterMessage] = useState(""); const completedCount = completed.filter((id) => steps.some((step) => step.id === id)).length;
  useEffect(() => { try { const saved = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) || "[]"); if (Array.isArray(saved)) setCompleted([...new Set(saved.filter(id => steps.some(step => step.id === id)))]); } catch { setChapterMessage("Saved chapter progress is unavailable."); } setChapterReady(true); }, [steps]);
  function toggleComplete(id) {
    const next = completed.includes(id) ? completed.filter(item => item !== id) : [...completed, id];
    setCompleted(next);
    try { window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); setChapterMessage("Chapter progress saved in this browser."); }
    catch { setChapterMessage("Could not save chapter progress. Your checks will last only for this visit."); }
  }
  return <ReaderLayout title="Java Backend Engineer roadmap" description="A guided Java backend journey connecting lessons, investigations, build exercises, interview practice, and review.">
    <Head><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", name: "Complete Java Backend Learning Path", numberOfItems: steps.length, itemListElement: steps.map(tutorial => ({ "@type": "ListItem", position: tutorial.step, name: tutorial.title, url: `${SITE_URL}/java/tutorial/${slugifyJavaTutorial(tutorial.title)}` })) }) }} /></Head>
    <header className={styles.hero}><p className={styles.eyebrow}>JAVA BACKEND ENGINEER · SIX STAGES</p><h1>Java Backend Engineer roadmap</h1><p className={styles.lead}>Build understanding from Java fundamentals to reliable services, then practise explaining your decisions in an interview.</p><p>New to Java? Follow the numbered chapters below, starting with JDK setup. Each chapter links to the next in this same order. After the foundations, use the project journey to practise applying what you learned.</p></header>
    <p><Link href="/learn/java">Take Core and Advanced Java with a standalone file indexer</Link></p>
    <section aria-label="Coverage and levels"><h2>Choose depth before breadth</h2><p><strong>Beginner:</strong> learn syntax and explain a small example. <strong>Intermediate:</strong> combine APIs and defend design trade-offs. <strong>Senior:</strong> analyze runtime behavior, concurrency or operational failure boundaries. Labels describe depth, not mandatory prerequisites.</p><p>Auto-checked diagnosis questions are available in <Link href="/detective">debugging cases</Link>; scheduled spaced review is available in the <Link href="/practice?workspace=java-digest">Java practice workspace (profile required)</Link>. Chapter checkboxes here record self-assessed completion.</p><p>The numbered tutorial is a Java foundation, not complete algorithms or infrastructure coverage. For linked lists, stacks, queues, trees, heaps, backtracking, greedy, intervals and tries, use the <Link href="/senior-java-interview/part-9">coding practice guide</Link> and <Link href="/practice?workspace=dsaLab">DSA visual practice (profile required)</Link>.</p><p>Kafka and Redis have <Link href="/java">interview guides</Link>. Docker, Kubernetes, AOP/proxies, logging and reactive/WebFlux do not yet have dedicated chapters in this roadmap. Guide or question coverage is not a full tutorial. Use the <Link href="/explore">library search</Link> to find available material.</p></section>
    <section aria-labelledby="chapter-checklist">
      <h2 id="chapter-checklist">Complete chapter checklist</h2>
      <div className={javaStyles.progress}>
        <span id="chapter-progress">{completedCount} of {steps.length} chapters complete</span>
        <progress aria-labelledby="chapter-progress" value={completedCount} max={steps.length} />
      </div>
      <p className={javaStyles.progressStatus} role="status">{chapterMessage}</p>
      {groups.map(group => (
        <details key={group.title} className={javaStyles.chapterGroup}>
          <summary>
            <span>{group.title}</span>
            <span className={javaStyles.chapterCount}>{group.steps.length} chapters</span>
          </summary>
          <p className={javaStyles.groupDescription}>{group.description}</p>
          <ol className={javaStyles.chapterList} start={group.steps[0].step}>
            {group.steps.map(tutorial => (
              <li key={tutorial.id}>
                <div className={javaStyles.chapterRow}>
                  <div>
                    <div className={javaStyles.chapterHeading}>
                      <Link className={javaStyles.chapterLink} prefetch={false} href={`/java/tutorial/${slugifyJavaTutorial(tutorial.title)}`}>{tutorial.title} <span aria-hidden="true">→</span></Link>
                      <span className={javaStyles.chapterLevel}>{tutorial.level}</span>
                    </div>
                    <p className={javaStyles.chapterDescription}>{tutorial.summary}</p>
                  </div>
                  <label className={javaStyles.completion}>
                    <input type="checkbox" aria-label={`${tutorial.title} complete`} disabled={!chapterReady} checked={completed.includes(tutorial.id)} onChange={() => toggleComplete(tutorial.id)} />
                    <span>Complete</span>
                  </label>
                </div>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </section><JavaBackendJourney /><p><Link href="/java/releases">Explore the Java 8–26 release learning path →</Link></p><div className={styles.actions}><Link href="/java">Browse Java guides</Link><Link href="/practice?workspace=java-digest">Open Java Digest</Link></div>
  </ReaderLayout>;
}
