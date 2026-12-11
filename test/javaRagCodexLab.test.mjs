import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RAG_ANSWER_SOURCE, RAG_RETRIEVAL_SOURCE } from '../lib/javaRagLabExamples.mjs';

const archive = fileURLToPath(new URL('../public/java-rag-codex-lab.zip', import.meta.url));
const mavenSettings = fileURLToPath(new URL('./fixtures/spring-blog/settings.xml', import.meta.url));

test('the downloadable Java RAG lab extends the existing File Indexer offline', () => {
  const directory = mkdtempSync(join(tmpdir(), 'java-rag-course-'));
  try {
    execFileSync('unzip', ['-q', archive, '-d', directory]);
    const cwd = join(directory, 'java-rag-codex-lab');
    const original = 'existing-java-indexer/src/main/java/learning/javaindex/Indexer.java';
    assert.deepEqual(
      readFileSync(join(cwd, original)),
      readFileSync(new URL('../public/java-indexer-lab/src/main/java/learning/javaindex/Indexer.java', import.meta.url)),
    );
    assert.equal(readFileSync(join(cwd, 'src/RagRetrieval.java'), 'utf8'), RAG_RETRIEVAL_SOURCE);
    assert.equal(readFileSync(join(cwd, 'src/RagAnswers.java'), 'utf8'), RAG_ANSWER_SOURCE);
    const output = execFileSync('sh', ['verify.sh'], { cwd, encoding: 'utf8', timeout: 75_000 });
    assert.match(output, /Packaged CLI passed: build and search in separate JVMs/);
    assert.match(output, /File Indexer RAG integration checks passed/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the packaged optional provider passes its local HTTP contract tests', () => {
  const directory = mkdtempSync(join(tmpdir(), 'java-rag-provider-'));
  try {
    execFileSync('unzip', ['-q', archive, '-d', directory]);
    const cwd = join(directory, 'java-rag-codex-lab');
    const provider = 'provider/src/main/java/OpenAiRagGenerator.java';
    assert.deepEqual(
      readFileSync(join(cwd, provider)),
      readFileSync(new URL(`../content/java-rag-codex-lab/${provider}`, import.meta.url)),
    );
    execFileSync('mvn', ['-B', '-s', mavenSettings, '-f', 'provider/pom.xml', 'test'], {
      cwd, encoding: 'utf8', timeout: 120_000,
    });
    const results = readFileSync(join(cwd, 'provider/target/surefire-reports/OpenAiRagGeneratorTest.txt'), 'utf8');
    assert.match(results, /Tests run: [1-9]\d*, Failures: 0, Errors: 0, Skipped: 0/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the plugin archive agrees with the current marketplace and the authored skill', () => {
  const read = file => execFileSync('unzip', ['-p', archive, `java-rag-codex-lab/${file}`], { encoding: 'utf8' });
  const marketplace = JSON.parse(read('marketplace/.agents/plugins/marketplace.json'));
  const [entry] = marketplace.plugins;
  const pluginPath = `marketplace/${entry.source.path.slice(2)}`;
  const plugin = JSON.parse(read(`${pluginPath}/plugin.json`));
  assert.equal(plugin.name, entry.name);
  assert.match(plugin.$schema, /agent-plugins\.org\/schemas\//);
  const skillPath = `${pluginPath}/skills/java-rag-review/SKILL.md`;
  assert.equal(read(skillPath), readFileSync(new URL(`../content/java-rag-codex-lab/${skillPath}`, import.meta.url), 'utf8'));
  assert.match(read(skillPath), /^---\nname: java-rag-review\n/);

  const directory = mkdtempSync(join(tmpdir(), 'java-rag-plugin-'));
  try {
    execFileSync('unzip', ['-q', archive, '-d', directory]);
    const cwd = join(directory, 'java-rag-codex-lab');
    const guide = readFileSync(join(cwd, 'CODEX.md'), 'utf8');
    assert.equal(guide, readFileSync(new URL('../content/java-rag-codex-lab/CODEX.md', import.meta.url), 'utf8'));
    const blocks = [...guide.matchAll(/```sh\n([\s\S]*?)```/g)].map(match => match[1]);
    const author = blocks.find(block => block.startsWith('mkdir -p .agents/skills'));
    const assemble = blocks.find(block => block.startsWith('mkdir -p .agents/plugins'));
    assert.ok(author && assemble);
    execFileSync('sh', ['-ec', author], { cwd });
    const source = join(cwd, '.agents/skills/java-rag-review/SKILL.md');
    const edit = '\nCheck the original separate-JVM verification.\n';
    appendFileSync(source, edit);
    execFileSync('sh', ['-ec', assemble], { cwd });
    assert.equal(existsSync(source), false);
    assert.equal(readFileSync(join(cwd, skillPath.replace(/^marketplace\//, '')), 'utf8'), read(skillPath) + edit);
    assert.equal(readFileSync(join(cwd, '.agents/plugins/marketplace.json'), 'utf8'),
      read('marketplace/.agents/plugins/marketplace.json'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
