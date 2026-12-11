#!/bin/sh
set -eu
cd "$(dirname "$0")"
sh existing-java-indexer/verify.sh
lab_work=$(mktemp -d "${TMPDIR:-/tmp}/java-rag-checks.XXXXXX")
trap 'rm -rf "$lab_work"' EXIT
mkdir "$lab_work/classes" "$lab_work/corpus"
javac --release 21 -d "$lab_work/classes" \
  existing-java-indexer/src/main/java/learning/javaindex/*.java \
  src/learning/javaindex/IndexerEvidence.java src/*.java test/*.java
java -cp "$lab_work/classes" JavaRagLabChecks
java -cp "$lab_work/classes" RagIndexerChecks "$lab_work/corpus" existing-java-indexer/sample
java -cp "$lab_work/classes" IndexerRag existing-java-indexer/sample 'java maps' > "$lab_work/output"
grep -Fx 'Java collections and maps' "$lab_work/output"
grep -F 'Evidence supplied: collections.txt' "$lab_work/output"
