# Build a Java RAG feature and review it with Codex

Use a full JDK 21 or newer and a POSIX shell. Run everything from the extracted
`java-rag-codex-lab` directory. The offline steps use the two synthetic File
Indexer sample files and can run without a model account or API key.

## 1. Run the existing project and the RAG command

```sh
sh verify.sh
sh run.sh 'java maps'
sh run.sh 'unmatchedword'
```

The verification script first runs the original File Indexer checks, including
build and search from separate JVMs. It then checks the RAG core and runs the
companion command. The matching query prints text from `collections.txt` and
the evidence filenames. The unmatched query prints an explicit no-answer
message. The offline generator returns the highest-ranked passage verbatim.

## 2. Follow the Java code

1. Open `existing-java-indexer/src/main/java/learning/javaindex/SearchIndex.java`
   and find its all-terms search. This is the existing keyword search contract.
2. In `src/learning/javaindex/IndexerEvidence.java`, the sibling command indexes
   the trusted demo directory, then collects the union of single-term hits. It
   reopens only candidate files on the fixed sample allowlist. Each file is one
   passage. The allowlist controls model evidence, while the local index reads
   the trusted directory.
3. In `src/RagRetrieval.java`, count distinct matching terms for each eligible
   passage. Sort highest score first and use the source ID as a tie-breaker.
4. In `src/RagAnswers.java`, pass only the selected passages to a generator.
   Skip generation if none match. Read `src/IndexerRag.java` for the command
   that wires the existing search to that answer boundary.
5. Add a synthetic question and expected first evidence ID to the test
   fixtures, then run `sh verify.sh` again. Leave the base project's
   `build` and `search` commands working as before.

The evidence list identifies passages supplied to the generator. Verifying
that each model claim follows from a specific passage is a separate task.
The fixed sample allowlist assumes a trusted, stable local directory. A
multi-user application needs caller authorization and revision checks before
prompt assembly and before returning cached answers.

## 3. Try the optional model generator

The separate Maven module contains a Responses API adapter and tests with a
local HTTP stub. Run the tests first. They need Maven dependencies but use no
model credentials.

```sh
mvn -q -f provider/pom.xml test
```

With `OPENAI_API_KEY` and `OPENAI_MODEL` already set in the environment, this
explicit opt-in sends your question and selected **synthetic** passages to
the OpenAI API and can incur usage charges.

```sh
mvn -q -f provider/pom.xml compile exec:java '-Drag.question=java maps'
```

The model's wording may vary. Check its claims against the displayed evidence.

## 4. Create and package the Codex skill

Work through [CODEX.md](CODEX.md) to author a repository skill, package it as a
portable plugin, install it through a local marketplace, and invoke it in the
existing Java project. Use the same query and test outputs as review evidence.
The plugin packages the development workflow. The separate Java provider
module owns the application's model calls.
