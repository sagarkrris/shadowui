import { RAG_ANSWER_SOURCE, RAG_RETRIEVAL_SOURCE } from './javaRagLabExamples.mjs';

const retrieval = 'https://developers.openai.com/api/docs/guides/retrieval';
const responses = 'https://developers.openai.com/api/reference/resources/responses/methods/create';
const skills = 'https://learn.chatgpt.com/docs/build-skills';
const plugins = 'https://developers.openai.com/plugins/build/plugins';
const question = 'How would you add a RAG answer to an existing Java search tool and verify that it uses only approved evidence?';

export const JAVA_RAG_CODEX_BLOG = {
  id: 'java-rag-codex-lab',
  title: 'Build a Java RAG feature and review it with Codex',
  category: 'AI engineering',
  javaRelease: 21,
  references: [
    ['Retrieval and ranking', retrieval], ['OpenAI Responses API', responses],
    ['Codex skills authoring and discovery', skills], ['Portable plugin packaging and local testing', plugins],
  ],
  summary: 'Add a grounded answer command to the Java File Indexer, then author a Codex skill and package it as a local plugin to review the change.',
  lessons: [
    'Rank eligible passages and skip generation when evidence is missing.',
    'Extend the existing File Indexer and run its original checks alongside the new command.',
    'Create SKILL.md, package it with a portable plugin manifest, and invoke it against the Java project.',
  ],
  sections: [
    { heading: 'Start with retrieval-augmented generation', body: 'RAG searches a knowledge source at request time and gives selected passages to an answer generator. In this lab a passage is one small sample text file, and a keyword match is enough to show the data flow. The offline generator returns evidence text verbatim. An optional adapter in the download calls the Responses API for generated prose. Both paths use the same evidence selection.' },
    { heading: 'Extend the File Indexer', body: 'The downloaded project includes the original Java File Indexer. A companion command reuses its keyword index for candidate lookup and ranks small approved passages before handing them to a generator. The original build and search commands remain available. The sample file allowlist demonstrates filtering in a trusted directory. A production service would apply the caller’s authorization and check current source revisions.' },
    { heading: 'Turn the review steps into a skill', body: 'Author a repository skill with a name, a trigger description, ordered verification steps, and an output format. Run it against the Java change, then copy the same skill into the plugin’s skills directory and give the package a portable plugin.json. The development workflow reviews the code and tests. Java alone owns the model integration at runtime.' },
  ],
  example: 'Question → existing keyword search → approved passages → rank top matches → answer with evidence IDs or abstain',
  interviewQuestions: [question],
  interviewQa: [{
    question,
    answer: 'I would keep the existing Java search contract and add an answer command next to it. RAG means retrieving relevant evidence before generating the answer, so I would put evidence selection behind a small Java boundary. In this lab the index finds candidates, the application filters against a fixed sample allowlist and ranks distinct keyword overlap, and only selected passages reach the generator. I would show the original search still passes, test an approved hit and a matching denied file, and prove a miss never calls the generator. The simple ranker is inspectable but misses synonyms. I would measure retrieval recall before replacing it and preserve the same authorization boundary. If an interviewer asks whether listed source IDs prove every model claim, I would explain that they identify the actual input passages. Verifying individual claims needs its own evaluation or a stricter answer contract.',
  }],
  practice: 'Add a synthetic question with a known answer and one with no supporting evidence. Have your local Codex skill review the search-to-answer boundary and compare its report with the Java test behavior.',
  capstone: {
    title: 'Hands-on lab with the existing Java File Indexer',
    scenario: 'Use a full JDK 21 or later and a POSIX shell. The download contains the original File Indexer, the Java RAG extension, a separate optional Maven adapter, and a portable Codex plugin example.',
    steps: [
      'Extract the project and run the offline commands. Compare the evidence output for java maps with the no-answer result for unmatchedword. The first check runs the original Indexer as well as the new command.',
      'Read the two Java examples alongside IndexerEvidence.java and IndexerRag.java in the lab. Add a synthetic fixture and use the tests to establish what the generator was actually given.',
      'Follow CODEX.md to create the repository skill, try it on the checked-out Java project, and package the same SKILL.md in the local marketplace. Invoke the installed skill in a fresh session and compare the review with actual test output.',
      'Optional. Run the Maven adapter tests against their local HTTP stub. An explicit model-backed run uses your own OpenAI API access and sends the selected synthetic sample passages.',
    ],
    outcome: 'You can run the existing search and the RAG extension, demonstrate abstention on a miss, and review the integration with the same workflow as a repository skill and a plugin.',
    download: { href: '/java-rag-codex-lab.zip', label: 'Download the Java RAG and Codex lab' },
    commands: [
      { label: 'Run the existing project and the offline RAG examples', code: "sh verify.sh\nsh run.sh 'java maps'\nsh run.sh 'unmatchedword'" },
      { label: 'Inspect the skill, plugin manifest, and local marketplace', code: "cat marketplace/plugins/java-rag-tools/skills/java-rag-review/SKILL.md\ncat marketplace/plugins/java-rag-tools/plugin.json\ncat marketplace/.agents/plugins/marketplace.json\ncat CODEX.md" },
      { label: 'Test and optionally run the model adapter', code: "mvn -q -f provider/pom.xml test\n# With OPENAI_API_KEY and OPENAI_MODEL set, send only the synthetic sample evidence.\nmvn -q -f provider/pom.xml compile exec:java '-Drag.question=java maps'" },
    ],
  },
};

export const JAVA_RAG_CODEX_CHAPTERS = [
  {
    title: '1. Retrieve and rank approved passages',
    lesson: 'A passage is a small text unit with a stable source ID. For this small corpus, tokenize the question and candidate text and score each eligible passage by the number of terms they share. Keep positive matches, sort by descending score, then by source ID, and take a bounded number. This ranking is deterministic and needs no external index in the standalone example. The capstone reuses the existing Java File Indexer to narrow the candidate set.',
    diagram: 'Question + approved corpus → filter → rank matching terms → select bounded evidence',
    walkthrough: 'The Java 21 fixture puts a denied passage with several matching words next to public Java passages. The caller supplies an eligibility predicate. The denied passage never reaches the score-and-select step. Ties use the source ID so the same data gives reproducible evidence regardless of input order.',
    whenToUse: 'Use lexical ranking for a small corpus or questions with exact product terms. Observe missed synonyms before adding embeddings.',
    avoid: 'Avoid ranking globally and then dropping unauthorized top results when you can filter the candidate scope earlier. Keep access decisions outside the model.',
    example: RAG_RETRIEVAL_SOURCE,
    authoredPractice: true,
    exercise: 'Add two approved passages with the same number of distinct query matches. Reverse their input order and check that the returned IDs still use the same order. Then add a higher-scoring denied passage.',
    quiz: 'Can an unauthorized passage take a top slot in this implementation?',
    answer: 'No. The eligibility filter runs before scoring and truncating the result. The test also verifies that an unauthorized match never reaches the generator in the answer step.',
  },
  {
    title: '2. Generate from evidence or abstain',
    lesson: 'Give the answer generator only the question and selected passages. A miss skips generation and a refused or empty model result produces no answer. The application returns evidence IDs from the selected passages rather than relying on the model to invent file names. The offline adapter demonstrates that boundary by selecting the top passage. The separate Maven adapter in the download provides an opt-in Responses API run.',
    diagram: 'Selected passages → generator → answer + evidence IDs | no eligible evidence → abstain',
    walkthrough: 'Run the companion command for java maps and read the evidence line. Run it again with unmatchedword and see the no-answer result. The test replaces the generator with a function that would fail if called on a miss. The model adapter uses the same generator interface, and its local HTTP tests need no API key.',
    whenToUse: 'Add the generator behind an existing search feature when a short synthesis is useful and the caller can still inspect the evidence.',
    avoid: 'Avoid presenting the evidence list as verified claim-level citations. A well-formed model response can still be unsupported.',
    example: RAG_ANSWER_SOURCE,
    authoredPractice: true,
    exercise: 'Replace the generator with one that returns an empty result even on a valid hit. Verify abstention. Then restore the offline generator and compare the output to the source file.',
    quiz: 'Where do the returned evidence IDs come from?',
    answer: 'The Java answer service derives them from the passages it selected and sent to the generator. They show the sources supplied for the answer. A claim-by-claim citation check is separate.',
  },
];
