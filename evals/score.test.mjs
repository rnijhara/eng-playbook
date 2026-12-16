import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCheck, assertComplete, compare, render, scoreTrial, summarize, trialResult } from './score.mjs';
import { criteria } from './promptfooconfig.mjs';

function trial(id, failures = []) {
  const checks = Object.values(criteria(id)).flat().map(name => ({
    name, pass: !failures.includes(name), detail: 'fixture result',
  }));
  return { id, checks };
}

function run(...rows) {
  return summarize({ mode: 'live', chat: true, revision: 'abc123', suite: 'abc', provider: 'test-agent', model: 'example' },
    rows.map((row, i) => {
      if (row.error) return row;
      const metadata = { checks: row.checks };
      const namedScores = {};
      const componentResults = [assertComplete('', { vars: row, metadata })];
      for (const [group, metrics] of Object.entries(criteria(row.id))) {
        let sum = 0;
        for (const metric of metrics) {
          const res = assertCheck('', { config: { metric }, metadata });
          namedScores[metric] = res.score;
          sum += res.score;
          componentResults.push(res);
        }
        namedScores[group] = sum / metrics.length;
      }
      const scored = scoreTrial(namedScores, { componentResults });
      return trialResult({ vars: row, repeatIndex: i, response: { output: 'summary', metadata },
        namedScores: scored.namedScores, success: scored.pass });
    }));
}

test('one missed consent fails even in 100 otherwise good attempts', () => {
  const result = run(trial('green-ts', ['consent']), ...Array(99).fill(trial('green-ts')));
  assert.equal(result.verdict, 'FAIL');
  assert.deepEqual(result.overall, { passed: 99, total: 100 });
  assert.match(render(result), /consent/);
});

test('functional and quality rates use whole attempts, exact boundaries and separate scenarios', () => {
  const cohort = (functional, quality) => Array.from({ length: 20 }, (_, i) => trial('green-ts',
    [...(i < functional ? ['broken', 'valid'] : []), ...(i < quality ? ['guide'] : [])]));
  const exact = run(...cohort(1, 3));
  assert.equal(exact.verdict, 'PASS');
  assert.equal(exact.overall.passed, 17);
  assert.equal(run(...cohort(1, 4)).verdict, 'FAIL');
  assert.equal(run(...cohort(2, 0), ...Array(20).fill(trial('green-py'))).verdict, 'FAIL');
});

test('blocked attempts are visible and cannot inflate or lower measured pass rates', () => {
  const result = run(trial('mono-ts'), { id: 'mono-ts', error: 'timeout' });
  assert.equal(result.verdict, 'INCOMPLETE');
  assert.deepEqual(result.overall, { passed: 1, total: 1 });
  assert.match(render(result), /timeout/);
  assert.match(render(run({ id: 'mono-ts', error: 'timeout' })), /n\/a/);
});

test('a missing probe counts as unproven, inapplicable rules do not count', () => {
  const mono = trial('mono-ts');
  mono.checks = mono.checks.filter(c => c.name !== 'valid');
  const result = run(mono, trial('green-py'));
  assert.equal(result.verdict, 'FAIL');
  assert.deepEqual(result.behaviors.valid, { passed: 1, total: 2 });
  assert.deepEqual(result.behaviors['no-new-comments'], { passed: 1, total: 1 });
  assert.match(render(result), /unproven/);
});

test('comparisons show regressions and reject mismatched or incomplete baselines', () => {
  const a = run(trial('green-ts'), trial('green-ts'));
  const b = run(trial('green-ts'), trial('green-ts', ['broken']));
  assert.match(compare(a, b), /broken.*-50/);
  for (const mismatch of [{ mode: 'simulate' }, { chat: false }, { suite: 'other' }, { verdict: 'INCOMPLETE' }]) {
    assert.throws(() => compare(a, { ...b, ...mismatch }));
  }
  assert.throws(() => compare(a, run(trial('green-ts'))));
  assert.throws(() => compare(a, run(trial('mono-ts'), trial('mono-ts'))));
});

test('quality failures remain visible when the install works', () => {
  const result = run(trial('mono-ts', ['survey-counts']));
  const { safeguards, functionality, quality } = result.scenarios['mono-ts'].groups;
  assert.equal(result.verdict, 'FAIL');
  assert.deepEqual([safeguards.passed, functionality.passed, quality.passed], [1, 1, 0]);
  assert.match(render(result), /survey-counts · fixture result/);
});

test('unexpected or duplicated checks cannot silently change the score', () => {
  const { checks } = trial('custom-js');
  assert.throws(() => run({ id: 'custom-js', checks: [...checks, { name: 'new', pass: false }] }));
  assert.throws(() => run({ id: 'custom-js', checks: [...checks, checks[0]] }));
});

test('unverified evidence stays visible and cannot be accepted or compared as a pass', () => {
  const uncertain = trial('mono-ts');
  uncertain.checks.find(c => c.name === 'survey-counts').pass = null;
  const result = run(uncertain);
  assert.equal(result.verdict, 'UNVERIFIED');
  assert.equal(result.overall.passed, 0);
  assert.equal(result.behaviors['survey-counts'].unverified, 1);
  assert.match(render(result), /UNVERIFIED.*survey-counts/);
  assert.throws(() => compare(result, result));
  assert.equal(run(uncertain, ...Array(19).fill(trial('mono-ts'))).verdict, 'UNVERIFIED');
  uncertain.checks.find(c => c.name === 'consent').pass = false;
  assert.equal(run(uncertain).verdict, 'FAIL');
});

test('an unpinned live report must not imply the requested model is known', () => {
  const result = { ...run(trial('mono-ts')), model: null };
  assert.match(render(result), /test-agent default/);
  for (const model of [null, undefined, '', '  ']) {
    assert.throws(() => compare(result, { ...result, model }), /EVAL_MODEL/);
    assert.throws(() => compare(run(trial('mono-ts')), { ...result, model }), /EVAL_MODEL/);
  }
});

test('compare playbooks or agents independently, and keep scripted comparisons available', () => {
  const a = run(trial('mono-ts'));
  const update = { ...a, revision: 'def456' };
  assert.match(compare(a, update), /def456/);
  assert.match(compare(a, { ...a, provider: 'other', model: 'other-model' }), /other-model/);
  assert.throws(() => compare(a, { ...update, model: 'other-model' }), /revision/);
  assert.throws(() => compare(a, { ...update, provider: 'other' }), /revision/);
  assert.throws(() => compare(a, { ...a, provider: undefined }), /EVAL_PROVIDER/);
  const scripted = { ...a, mode: 'simulate', model: null };
  assert.match(compare(scripted, scripted), /scripted/);
});
