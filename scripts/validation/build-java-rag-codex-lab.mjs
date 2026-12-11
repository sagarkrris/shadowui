import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAG_ANSWER_SOURCE, RAG_RETRIEVAL_SOURCE } from '../../lib/javaRagLabExamples.mjs';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const name = 'java-rag-codex-lab';
const temporary = mkdtempSync(join(tmpdir(), `${name}-`));
const lab = join(temporary, name);
try {
  cpSync(join(workspace, 'content', name), lab, {
    recursive: true,
    filter: path => !['target', '.DS_Store'].includes(basename(path)),
  });
  cpSync(join(workspace, 'public/java-indexer-lab'), join(lab, 'existing-java-indexer'), { recursive: true });
  mkdirSync(join(lab, 'src'), { recursive: true });
  for (const [filename, source] of [['RagRetrieval.java', RAG_RETRIEVAL_SOURCE], ['RagAnswers.java', RAG_ANSWER_SOURCE]]) {
    writeFileSync(join(lab, 'src', filename), source);
  }
  cpSync(join(workspace, 'test/fixtures/JavaRagLabChecks.java'), join(lab, 'test/JavaRagLabChecks.java'));
  const archive = join(temporary, `${name}.zip`);
  execFileSync('jar', ['--create', '--no-manifest', '--date=2020-01-01T00:00:00Z', '--file', archive,
    '-C', temporary, name]);
  renameSync(archive, join(workspace, 'public', `${name}.zip`));
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
