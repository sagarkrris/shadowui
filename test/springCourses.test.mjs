import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('the Orders API download matches the published files and packages with real Boot and database tests', () => {
  const destination = mkdtempSync(join(tmpdir(), 'spring-orders-test-'));
  try {
    const archive = fileURLToPath(new URL('../public/spring-orders-lab.zip', import.meta.url));
    const source = fileURLToPath(new URL('../public/spring-labs/', import.meta.url));
    const sourceFiles = readdirSync(join(source, 'src'), { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => relative(source, join(entry.parentPath, entry.name)));
    const files = ['pom.xml', 'Dockerfile', '.dockerignore', ...sourceFiles].sort();
    const archived = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n').sort();
    assert.deepEqual(archived, files.map(file => 'spring-orders/' + file));
    execFileSync('unzip', ['-q', archive, '-d', destination]);
    const project = join(destination, 'spring-orders');
    for (const file of files) {
      assert.deepEqual(readFileSync(join(project, file)), readFileSync(join(source, file)), file);
    }
    const settings = fileURLToPath(new URL('./fixtures/spring-blog/settings.xml', import.meta.url));
    try {
      execFileSync('mvn', ['-B', '-s', settings, 'package'], {
        cwd: project, encoding: 'utf8', stdio: 'pipe', timeout: 180_000,
      });
    } catch (error) {
      assert.fail([error.message, error.stdout, error.stderr].filter(Boolean).join('\n'));
    }
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
});
