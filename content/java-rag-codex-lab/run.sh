#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$#" -ne 1 ]; then
  printf '%s\n' "Usage: sh run.sh 'java maps'" >&2
  exit 2
fi
lab_classes=$(mktemp -d "${TMPDIR:-/tmp}/java-rag-run.XXXXXX")
trap 'rm -rf "$lab_classes"' EXIT
javac --release 21 -d "$lab_classes" \
  existing-java-indexer/src/main/java/learning/javaindex/*.java \
  src/learning/javaindex/IndexerEvidence.java src/*.java
java -cp "$lab_classes" IndexerRag existing-java-indexer/sample "$1"
