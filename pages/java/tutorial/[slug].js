import { SITE_URL } from "../../../lib/siteUrl.mjs";
import LessonPractice from "../../../components/learning/LessonPractice";
import Head from "next/head";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { JAVA_TUTORIAL_CATALOG, JAVA_CURATED_TUTORIAL_CATALOG, getJavaTutorialBySlug, slugifyJavaTutorial } from "../../../lib/javaDigest.mjs";
import { getJavaChapterNavigation, JAVA_CURRICULUM_GROUPS } from "../../../lib/javaCurriculum.mjs";
import ReadableFlowDiagram from "../../../components/learning/ReadableFlowDiagram";
import AnswerAtAGlance, { LearningCode } from "../../../components/learning/AnswerAtAGlance";
import javaStyles from "../../../styles/JavaLearning.module.css";

export default function JavaTutorialArticle({ tutorial, previous, next }) {
  const courseMenu = useRef(null);
  useEffect(() => {
    if (courseMenu.current) courseMenu.current.open = window.matchMedia("(min-width: 960px)").matches;
  }, [tutorial.id]);

  const share = () => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: tutorial.title, url }).catch((error) => {
        if (error?.name === "AbortError") return;
        if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
      });
  } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
  };
  if (tutorial.editorialStatus !== "curated") {
    return <>
      <Head><title>{`${tutorial.title} | Under editorial review | InterviewIQ Java`}</title><meta name="description" content={`${tutorial.title} is undergoing editorial review.`} /><meta name="robots" content="noindex, nofollow" /></Head>
      <main className="tutorial-article-page" style={{ background: "#ffffff", color: "#202124", padding: "32px 18px" }}><article style={{ margin: "0 auto", maxWidth: 920 }}>
        <nav style={{ color: "#1967d2", fontSize: 12, marginBottom: 20 }}><Link href="/">InterviewIQ</Link> / <Link href="/java">Java learning hub</Link> / {tutorial.title}</nav>
        <header style={{ borderBottom: "1px solid #dadce0", paddingBottom: 20 }}><div style={{ color: "#1967d2", fontSize: 12, fontWeight: 800, textTransform: "uppercase" }}>{tutorial.category} · {tutorial.level} · Java {tutorial.javaVersions}</div><h1 style={{ fontSize: "clamp(28px, 5vw, 48px)", lineHeight: 1.08, margin: "10px 0" }}>{tutorial.title}</h1><p style={{ color: "#5f6368", fontSize: 17, lineHeight: 1.55 }}>This topic is being rewritten as a source-reviewed learning chapter.</p></header>
        <section aria-labelledby="editorial-review" style={{ background: "#f8f9fa", border: "1px solid #9aa0a6", borderRadius: 8, display: "grid", gap: 10, marginTop: 20, padding: 16 }}><h2 id="editorial-review" style={{ color: "#1967d2", fontSize: 24 }}>Under editorial review</h2><p style={{ color: "#3c4043", lineHeight: 1.65 }}>The earlier template text for this topic was not independently reviewed. It has been removed rather than presented as verified guidance.</p><Link href="/?workspace=java-digest" style={{ color: "#1967d2", fontWeight: 700 }}>Browse verified Java chapters →</Link></section>
      </article></main>
    </>;
  }
  const sections = ["Start here", ...(tutorial.conciseLesson ? ["Java platform comparison"] : []), "Answer at a glance", "Example", ...(tutorial.output ? ["Expected result"] : []), "Walkthrough", "How to think", "Diagram", "Trade-offs and verification", "Common mistakes", "Production note", ...(tutorial.realWorldAnalogy ? ["Real-world analogy"] : []), "Retention exercise", "Interview answer", "Interview follow-up", ...(tutorial.relatedTopics?.length ? ["Related"] : []), "References and version context", "Article tools"];
  const questionEnd = tutorial.followUp.lastIndexOf("?") + 1;
  const followUps = tutorial.likelyFollowUps || [[tutorial.followUp.slice(0, questionEnd), tutorial.followUp.slice(questionEnd).trim()]];
  return <>
    <Head><title>{`${tutorial.title} | InterviewIQ Java`}</title><meta name="description" content={`${tutorial.title}: a practical Java tutorial with examples, production trade-offs, verification, and interview guidance.`} /><meta property="og:title" content={`${tutorial.title} | InterviewIQ Java`} /><meta property="og:description" content={tutorial.summary} /><link rel="canonical" href={`${SITE_URL}/java/tutorial/${slugifyJavaTutorial(tutorial.title)}`} /></Head>
    <main className={`tutorial-article-page ${javaStyles.tutorial}`}>
      <nav className={javaStyles.sectionNav} aria-label="Java sections" data-reader-transient>
        <Link href="/java">Java hub</Link>
        <Link href="/java/roadmap#chapter-checklist">Tutorials</Link>
        <Link href="/java/releases">Java releases</Link>
        <Link href="/senior-java-interview">Interview guide</Link>
        <Link href="/senior-java-interview/part-9">Data structures &amp; algorithms</Link>
        <Link href="/build">Projects</Link>
        <Link href="/practice?workspace=java-digest">Practice</Link>
      </nav>
      <article className={javaStyles.tutorialArticle}>
      <header className={javaStyles.articleHeader}>
        <nav aria-label="Breadcrumb"><Link href="/">InterviewIQ</Link> <span aria-hidden="true">/</span> <Link href="/java">Java learning hub</Link></nav>
        <div className={javaStyles.chapterMeta}>{tutorial.category} · {tutorial.level} · Java {tutorial.javaVersions}</div>
        <h1>{tutorial.title}</h1>
        <p className={javaStyles.articleSummary}>{tutorial.summary.startsWith(`${tutorial.title}: `) ? tutorial.summary.slice(tutorial.title.length + 2) : tutorial.summary}</p>
        <div className={javaStyles.articleByline}>
          <span>By {tutorial.author} · Updated <time dateTime={tutorial.reviewedAt}>{tutorial.reviewedAt}</time></span>
          <div className={javaStyles.articleActions}>
            <a href="#interview-answer">Interview answer <span aria-hidden="true">↓</span></a>
            <button type="button" onClick={() => window.print()}>Print / PDF</button>
            <button type="button" onClick={share}>Share article</button>
          </div>
        </div>
      </header>
      <aside className={javaStyles.sidebar} aria-label="Tutorial navigation" data-reader-transient>
        <nav className={javaStyles.chapterNavigation} aria-label="Java tutorial chapters">
          <details className={javaStyles.courseMenu} ref={courseMenu} key={tutorial.id}>
            <summary>Browse Java chapters</summary>
            {JAVA_CURRICULUM_GROUPS.map(([title, , chapterTitles]) => (
              <details className={javaStyles.courseGroup} key={title} open={chapterTitles.includes(tutorial.title)}>
                <summary>{title}</summary>
                <ul role="list">
                  {chapterTitles.map(chapterTitle => (
                    <li key={chapterTitle}>
                      <Link prefetch={false} aria-current={chapterTitle === tutorial.title ? "page" : undefined} href={`/java/tutorial/${slugifyJavaTutorial(chapterTitle)}`}>{chapterTitle}</Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </details>
        </nav>
        <nav className={javaStyles.contents} aria-label="On this page">
          <details>
            <summary>On this page</summary>
            <ul role="list">
              {sections.map((section) => <li key={section}><a href={`#${section.toLowerCase().replaceAll(" ", "-")}`}>{section}</a></li>)}
            </ul>
          </details>
        </nav>
      </aside>
      <div className={javaStyles.chapterBody}>
      <section id="start-here" className={javaStyles.preparation} aria-label="Chapter preparation">
        <h2>Start here</h2>
        <p className={javaStyles.chapterPosition}>Chapter {tutorial.chapterNumber} of {JAVA_CURATED_TUTORIAL_CATALOG.length}</p>
        <p className={javaStyles.preparationIntro}>{tutorial.beginner}</p>
        {tutorial.releaseInfo && (
          <div className={javaStyles.releaseRequirement} data-status={tutorial.releaseInfo.status}>
            <div>
              <strong>{tutorial.releaseInfo.status === "permanent" ? "Permanent feature" : tutorial.releaseInfo.status === "preview" ? "Preview lab — JDK 26 only" : "Incubator module — JDK 26 only"}</strong>
              {tutorial.releaseInfo.status === "permanent" && <span> · Release coverage {tutorial.releaseInfo.since}</span>}
            </div>
            <Link href="/java/releases">See the release path <span aria-hidden="true">→</span></Link>
          </div>
        )}
        <p className={javaStyles.prerequisite}>
          {previous ? <>Before you start, finish <Link href={`/java/tutorial/${slugifyJavaTutorial(previous.title)}`}>{previous.title}</Link> or check that you can explain its example.</> : "No Java knowledge assumed. Install a JDK, confirm java -version and javac -version in your terminal, and use a text editor to save the source below."}
        </p>
        <Link className={javaStyles.roadmapLink} href="/java/roadmap#chapter-checklist">See the complete chapter order and your progress <span aria-hidden="true">→</span></Link>
      </section>
      {tutorial.conciseLesson && <JavaPlatformComparison />}
      <div className={javaStyles.lessonSections}>
        <section id="answer-at-a-glance">
          <AnswerAtAGlance
            takeaway={tutorial.atAGlance.takeaway}
            note={tutorial.atAGlance.note}
            example={tutorial.atAGlance.example}
            exampleCode={tutorial.runnableExample?.source || tutorial.example}
            exampleLanguage={tutorial.title === "SQL foundations" ? "sql" : tutorial.title === "HTTP foundations" ? "http" : "java"}
            exampleNote={tutorial.exampleNote}
            commands={tutorial.runnableExample?.commands || tutorial.exampleCommands}
            output={tutorial.runnableExample?.output || tutorial.output}
            exampleId="example"
            outputId="expected-result"
          />
        </section>
        <Block id="walkthrough" title="Walkthrough">
          {!tutorial.conciseLesson && <p>{tutorial.walkthrough}</p>}
          <ol>{tutorial.traceSteps.map(step => <li key={step}>{step}</li>)}</ol>
        </Block>
        <Block id="how-to-think" title="How to think">{tutorial.howToThink}</Block>
        <section id="diagram">
          <h2>Diagram</h2>
          {tutorial.conciseLesson && (
            <figure className={javaStyles.platformLayers}>
              <div><strong>JDK</strong> · Developer tools and a runtime
                <div><strong>JRE</strong> · Standard libraries and runtime support
                  <div><strong>JVM</strong> · Class loading, bytecode execution and memory management</div>
                </div>
              </div>
              <figcaption>These are conceptual layers. Modern Java distributions package their runtime components differently.</figcaption>
            </figure>
          )}
          <ReadableFlowDiagram value={tutorial.diagram} steps={tutorial.diagramSteps} title={tutorial.conciseLesson ? "Compile and run path" : "See the concept flow"} />
        </section>
        <Block id="trade-offs-and-verification" title="Trade-offs and verification">{tutorial.verification}</Block>
        <Block id="common-mistakes" title="Common mistakes">
          {tutorial.mistakeItems ? <ul>{tutorial.mistakeItems.map(item => <li key={item}>{item}</li>)}</ul> : tutorial.mistakes}
        </Block>
        <Block id="production-note" title="Production note">{tutorial.productionNote}</Block>
        {tutorial.realWorldAnalogy && <Block id="real-world-analogy" title="Real-world analogy">{tutorial.realWorldAnalogy}</Block>}
        <Block id="retention-exercise" title="Retention exercise">
          <p>{tutorial.exercise}</p>
          <details>
            <summary>Show explained solution</summary>
            <p>{tutorial.solution}</p>
            {tutorial.diagnosticOutput && <LearningCode code={tutorial.diagnosticOutput} language="text" label="Illustrative compatibility diagnostics" />}
          </details>
        </Block>
        <Block id="interview-answer" title="Interview answer">
          {tutorial.interviewAnswer.split("\n\n").map(paragraph => <p key={paragraph}>{paragraph}</p>)}
        </Block>
        <Block id="interview-follow-up" title="Interview follow-up">
          {tutorial.likelyFollowUps && <h3>Likely follow-ups</h3>}
          <dl>
            {followUps.map(([question, answer]) => (
              <div key={question}><dt><strong>{question}</strong></dt><dd>{answer}</dd></div>
            ))}
          </dl>
        </Block>
        {tutorial.relatedTopics?.length > 0 && (
          <Block id="related" title="Related tutorials">
            <ul className={javaStyles.relatedList} role="list">
              {tutorial.relatedTopics.map(topic => <li key={topic}><Link href={`/java/tutorial/${slugifyJavaTutorial(topic)}`}>{topic}</Link></li>)}
            </ul>
          </Block>
        )}
      </div>
      <LessonPractice id={tutorial.id} title={tutorial.title} question={tutorial.interviewAnswer ? `Explain ${tutorial.title} and defend a boundary case.` : undefined} exercise={tutorial.exercise} />
      <section id="references-and-version-context" className={javaStyles.references} aria-label="Authoritative references">
        <h2>References and version context</h2>
        {tutorial.references?.length > 0 && (
          <ul className={javaStyles.referenceList} role="list">
            {tutorial.references.map(ref => (
              <li key={ref.url}>
                <a href={ref.url} target="_blank" rel="noreferrer">
                  <span>{ref.title}</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div id="article-tools" data-reader-tools-anchor />
      </div>
      <footer style={{ borderTop: "1px solid #dadce0", display: "flex", justifyContent: "space-between", marginTop: 28, paddingTop: 18 }}><span>{previous && <Link href={`/java/tutorial/${slugifyJavaTutorial(previous.title)}`} style={{ color: "#1967d2" }}>← {previous.title}</Link>}</span><span>{next && <Link href={`/java/tutorial/${slugifyJavaTutorial(next.title)}`} style={{ color: "#1967d2" }}>{next.title} →</Link>}</span></footer>
    </article></main>
  </>;
}

function JavaPlatformComparison() {
  return <section id="java-platform-comparison" className={javaStyles.platformComparison}>
    <h2>Java platform comparison</h2>
    <table>
      <thead><tr><th scope="col">Layer</th><th scope="col">What it provides</th><th scope="col">Where you see it</th></tr></thead>
      <tbody>
        <tr><th scope="row">JDK</th><td>Java Development Kit. The compiler and other developer tools alongside a runtime.</td><td><code>javac Greeting.java</code> produces the class file.</td></tr>
        <tr><th scope="row">JRE</th><td>Java Runtime Environment. The JVM, standard libraries, and supporting components.</td><td>A compatible runtime supplies the launcher and libraries for <code>java Greeting</code>.</td></tr>
        <tr><th scope="row">JVM</th><td>Java Virtual Machine. Loads and verifies class files, executes bytecode, and manages runtime memory.</td><td>The JVM invokes <code>main</code> from the compiled class.</td></tr>
      </tbody>
    </table>
  </section>;
}

function Block({ id, title, children }) {
  return <section id={id}><h2>{title}</h2><div>{children}</div></section>;
}

export function getStaticPaths() { return { paths: JAVA_TUTORIAL_CATALOG.map((tutorial) => ({ params: { slug: slugifyJavaTutorial(tutorial.title) } })), fallback: false }; }
export function getStaticProps({ params }) {
  const tutorial = getJavaTutorialBySlug(params.slug);
  if (!tutorial) return { notFound: true };
  const navigation = getJavaChapterNavigation(JAVA_CURATED_TUTORIAL_CATALOG, tutorial.id);
  return { props: { tutorial: JAVA_CURATED_TUTORIAL_CATALOG.find(lesson => lesson.id === tutorial.id) || tutorial, ...navigation } };
}
