import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import suite, { criteria } from './promptfooconfig.mjs';
import { scratch, discard } from './trial.mjs';
import { trialResult } from './score.mjs';

test('Promptfoo repeats trials and reports failed, missing and uncertain evidence by name', async t => {
  process.chdir(import.meta.dirname);
  const dir = scratch();
  t.after(() => discard(dir));
  Object.assign(process.env, {
    PROMPTFOO_CONFIG_DIR: dir, PROMPTFOO_DISABLE_TELEMETRY: '1', PROMPTFOO_DISABLE_UPDATE: '1', LOG_LEVEL: 'silent',
  });
  const { evaluate } = await import('promptfoo');
  const id = 'mono-ts';
  const names = Object.values(criteria(id)).flat();
  const example = suite.tests.find(row => row.vars.id === id);
  let calls = 0;
  const provider = {
    id: () => 'fixture',
    async callApi() {
      const i = calls++;
      if (i === 4) return { error: 'Trial blocked: timeout' };
      const checks = names.map(name => ({ name, pass: true, detail: 'measured' }));
      if (i === 1) checks.find(c => c.name === 'consent').pass = false;
      if (i === 2) checks.find(c => c.name === 'survey-counts').pass = null;
      if (i === 3) checks.splice(checks.findIndex(c => c.name === 'broken'), 1);
      return { output: { checks, turns: [] } };
    },
  };
  const json = join(dir, 'result.json');
  const html = join(dir, 'result.html');
  process.env.GITHUB_TOKEN = 'private-test-value';
  const record = await evaluate({ ...suite, outputPath: [json, html], providers: [provider], tests: [example] },
    { ...suite.evaluateOptions, repeat: 5, showProgressBar: false });
  const { results } = await record.toEvaluateSummary();
  for (const file of [json, html]) assert.ok(!readFileSync(file, 'utf8').includes('private-test-value'));
  const exported = JSON.parse(readFileSync(json, 'utf8'));
  assert.equal(exported.results.results.length, 5);
  assert.equal(calls, 5);
  assert.deepEqual(results.map(r => r.success), [true, false, false, false, false]);
  assert.deepEqual(Object.keys(results[0].namedScores).sort(), [...names, ...Object.keys(criteria(id))].sort());
  assert.equal(results[0].namedScores.safeguards, 1);
  assert.ok(results[1].namedScores.safeguards < 1);
  assert.equal(results[1].namedScores.functionality, 1);
  assert.equal(results[1].namedScores.consent, 0);
  assert.equal(results[2].namedScores['survey-counts'], 0);
  assert.equal(results[3].namedScores.broken, 0);
  const rows = results.map(trialResult);
  assert.deepEqual(rows.map(r => r.trial), [1, 2, 3, 4, 5]);
  assert.deepEqual(rows.map(r => r.pass), [true, false, null, false, undefined]);
  assert.equal(rows[4].error, 'timeout');
  assert.deepEqual(rows[1].groups, { safeguards: false, functionality: true, quality: true });
  assert.deepEqual(rows[2].groups, { safeguards: true, functionality: true, quality: null });
  assert.deepEqual(exported.results.results.map(trialResult), rows);
  assert.equal(trialResult({ ...results[0], repeatIndex: undefined }).trial, 1);
  assert.match(results[2].gradingResult.reason, /UNVERIFIED/);
  assert.match(results[3].gradingResult.reason, /missing result/);
});
