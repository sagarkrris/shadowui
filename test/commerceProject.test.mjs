import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { COMMERCE_PROJECT_MODULES, COMMERCE_PROJECT_PATH } from '../lib/commerceProject.mjs';
import { COMMERCE_DATA_INCIDENTS } from '../lib/commerceProjectDataIncidents.mjs';
import { COMMERCE_MESSAGING_INCIDENTS } from '../lib/commerceProjectMessagingIncidents.mjs';
import { COMMERCE_SETUP_INCIDENTS } from '../lib/commerceProjectSetupIncidents.mjs';
import { learningCatalogue } from '../lib/learningCatalog.mjs';

test('commerce measurement preserves outcomes, denominators, percentile and local scope', () => {
  const script = fileURLToPath(new URL('./fixtures/commerce-measure-checks.py', import.meta.url));
  execFileSync('python3', [script], { encoding: 'utf8', timeout: 10_000, stdio: 'pipe' });
});

test('the project course gives each registered checkpoint a worked example and an interview follow-up', () => {
  const course = learningCatalogue().find(entry => entry.href === COMMERCE_PROJECT_PATH);
  assert.ok(course);
  assert.deepEqual(course.lessons.map(lesson => lesson.href), COMMERCE_PROJECT_MODULES.map(item => COMMERCE_PROJECT_PATH + '#' + item.id));
  assert.equal(new Set(course.lessons.map(lesson => lesson.id)).size, course.lessons.length);
  for (const { id, example, answer, followUp, decisions, verification } of COMMERCE_PROJECT_MODULES) {
    assert.ok(example.split('\n\n').length >= 2, id);
    assert.ok(answer.trim() && followUp.question.trim() && followUp.answer.trim(), id);
    assert.ok(decisions.length > 1 && verification.trim(), id);
  }
});

test('troubleshooting anchors are unique and each case gives an investigation, a fix, and verification', () => {
  const incidents = [...COMMERCE_SETUP_INCIDENTS, ...COMMERCE_DATA_INCIDENTS, ...COMMERCE_MESSAGING_INCIDENTS];
  assert.equal(incidents.length, 14);
  assert.equal(new Set(incidents.map(item => item.id)).size, incidents.length);
  for (const incident of incidents) {
    assert.equal(incident.approach.length, 3, incident.id);
    assert.ok(incident.symptom.trim() && incident.fix.trim() && incident.verification.trim(), incident.id);
    assert.equal(new URL(incident.source.href).protocol, 'https:', incident.id);
  }
});

test('the fulfillment download builds the same Hibernate and message fixtures as its published source', () => {
  const destination = mkdtempSync(join(tmpdir(), 'commerce-fulfillment-test-'));
  try {
    const source = fileURLToPath(new URL('../public/commerce-fulfillment-lab/', import.meta.url));
    const archive = fileURLToPath(new URL('../public/commerce-fulfillment-lab.zip', import.meta.url));
    const settings = fileURLToPath(new URL('./fixtures/spring-blog/settings.xml', import.meta.url));
    const project = join(destination, 'commerce-fulfillment-lab');
    const files = readdirSync(source, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && !relative(source, entry.parentPath).split('/').includes('target'))
      .map(entry => relative(source, join(entry.parentPath, entry.name)))
      .sort();
    const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n').sort();
    assert.deepEqual(entries, files.map(file => 'commerce-fulfillment-lab/' + file));
    execFileSync('unzip', ['-q', archive, '-d', destination]);
    for (const file of files) {
      assert.deepEqual(readFileSync(join(project, file)), readFileSync(join(source, file)), file);
    }
    try {
      execFileSync('mvn', ['-B', '-s', settings, 'package'], {
        cwd: project, encoding: 'utf8', stdio: 'pipe', timeout: 180_000,
      });
    } catch (error) {
      assert.fail([error.message, error.stdout, error.stderr].filter(Boolean).join('\n'));
    }
    const manifest = execFileSync('unzip', ['-p', join(project, 'target/commerce-fulfillment-1.0.0.jar'), 'META-INF/MANIFEST.MF'], { encoding: 'utf8' });
    assert.match(manifest, /Main-Class: learning\.fulfillment\.FulfillmentApplication/);
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
