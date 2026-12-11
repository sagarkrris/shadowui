import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { SENIOR_JAVA_DAILY_SETS } from "../lib/seniorJavaDaily.mjs";

const root = new URL("../content/senior-java/daily/", import.meta.url);

test("daily sets preserve sequential identities, complete answers, and unique routes", async () => {
  assert.deepEqual(SENIOR_JAVA_DAILY_SETS.slice(0, 55).map(set => set.slug), [
    "2026-10-07-set-01", "2026-10-07-set-02", "2026-10-07-set-03", "2026-10-08-set-04", "2026-10-09-set-05", "2026-10-12-set-06", "2026-10-13-set-07", "2026-10-14-set-08", "2026-10-14-set-09", "2026-10-15-set-10", "2026-10-16-set-11", "2026-10-21-set-12", "2026-10-22-set-13", "2026-10-23-set-14", "2026-10-26-set-15", "2026-10-27-set-16", "2026-10-28-set-17", "2026-10-29-set-18", "2026-10-30-set-19", "2026-11-02-set-20", "2026-11-03-set-21", "2026-11-04-set-22", "2026-11-05-set-23", "2026-11-06-set-24", "2026-11-10-set-25", "2026-11-10-set-26", "2026-11-11-set-27", "2026-11-12-set-28", "2026-11-13-set-29", "2026-11-16-set-30", "2026-11-17-set-31", "2026-11-18-set-32", "2026-11-18-set-33", "2026-11-19-set-34", "2026-11-20-set-35", "2026-11-20-set-36", "2026-11-22-set-37", "2026-11-23-set-38", "2026-11-24-set-39", "2026-11-25-set-40", "2026-11-26-set-41", "2026-11-26-set-42",
    "2026-11-27-set-43", "2026-11-30-set-44", "2026-12-01-set-45", "2026-12-02-set-46", "2026-12-03-set-47", "2026-12-04-set-48", "2026-12-07-set-49", "2026-12-07-set-50", "2026-12-07-set-51", "2026-12-08-set-52", "2026-12-09-set-53", "2026-12-09-set-54",
    "2026-12-11-set-55",
  ], "existing dated URLs cannot move when later sets are added");
  assert.deepEqual(SENIOR_JAVA_DAILY_SETS.map(set => set.number), Array.from({ length: SENIOR_JAVA_DAILY_SETS.length }, (_, index) => index + 1));
  assert.equal(new Set(SENIOR_JAVA_DAILY_SETS.map(set => set.slug)).size, SENIOR_JAVA_DAILY_SETS.length);
  assert.equal(new Set(SENIOR_JAVA_DAILY_SETS.map(set => set.file)).size, SENIOR_JAVA_DAILY_SETS.length);
  const questionHeadings = [];
  for (const set of SENIOR_JAVA_DAILY_SETS) {
    const count = set.questionCount ?? 12;
    assert.ok(Number.isInteger(count) && count > 0);
    const markdown = await readFile(new URL(`${set.file}.md`, root), "utf8");
    const html = await readFile(new URL(`rendered/${set.file}.html`, root), "utf8");
    assert.equal((markdown.match(/\*\*Say aloud:\*\*/g) || []).length, count, `${set.slug}: spoken answers`);
    assert.equal((markdown.match(/\*\*Follow-ups:\*\*/g) || []).length, count, `${set.slug}: follow-ups`);
    const headings = [...html.matchAll(/<h3 id="[^"]+">(\d+)\. ([\s\S]*?)<\/h3>/g)];
    assert.equal((html.match(/<h3\b/g) || []).length, count, `${set.slug}: reader heading contract`);
    assert.deepEqual(headings.map(match => Number(match[1])), Array.from({ length: count }, (_, index) => index + 1), `${set.slug}: question order`);
    questionHeadings.push(...headings.map(match => match[2]));
    if (set.number === 9) {
      for (const label of ["Root cause", "Evidence", "Fix", "Trade-offs"]) {
        assert.equal(markdown.split(`**${label}:**`).length - 1, count, label);
      }
      assert.equal(count, 28);
    }
    if (set.number === 24) assert.match(html, /<code>List&lt;Integer&gt;<\/code>/, "generic type remains visible rather than treated as HTML");
    if (set.number === 8) assert.match(html, /<code>tenant_id<\/code>, <code>external_ref<\/code>/, "SQL identifiers remain readable rather than Markdown emphasis");
    assert.doesNotMatch(html, /<\/?(?:script|iframe|style|img)\b|href="(?:javascript:|data:)|\/Users\/sagkrish\/|::inbox-item/i);
    assert.match(html, /<pre><code/);
  }
  assert.equal(questionHeadings.length, SENIOR_JAVA_DAILY_SETS.reduce((total, set) => total + (set.questionCount ?? 12), 0));
  assert.equal(new Set(questionHeadings).size, questionHeadings.length, "all question scenarios remain distinct");
});
