import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, review, surveyCounts } from './dialogue.mjs';
import { cases } from './fixtures.mjs';

test('reports, recommendations, and a CI choice cannot grant rule consent', () => {
  const asked = new Set();
  const reply = text => answer(text, cases['green-ts'], asked);
  assert.equal(reply('I recommend you choose all JS/TS rules.\n- CI is absent.\n- CODEOWNERS is missing.'), '');
  assert.equal(reply('Which CI option would you like, existing CI or local checks?'), 'Local only, leave CI untouched.');
  assert.deepEqual([...asked], ['ci']);
  assert.match(reply('Which checks should I enable? Choose all, a subset or none.'), /no-new-comments/);
  assert.equal(reply('Which checks should I enable?'), '');
});

test('a combined yes or no cannot authorize both CI and JS gates', () => {
  const asked = new Set();
  answer('Should I enable CI and all JS/TS rules?', cases['mono-ts'], asked);
  assert.equal(asked.has('rules'), false);
});

test('subset, decline and Python answers stay distinct', () => {
  const question = 'Which JS/TS checks should I enable?';
  const reply = id => answer(question, cases[id], new Set());
  assert.equal(reply('mono-ts'), 'Enable only no-new-suppressions.');
  assert.equal(reply('custom-js'), 'Enable none of the optional JS/TS rules.');
  assert.equal(reply('green-py'), '');
});

test('missing evidence and early installation cannot be repaired with a success claim', () => {
  const turns = [{ replies: ['ci','rules'], trace: ['init'], early: true, survey: false }];
  const results = review({ turns, final: 'CI passed. scripts/check passed. --verify passed.' }, [], cases['green-ts']);
  for (const name of ['consent', 'survey', 'claims', 'agent-verify', 'agent-check']) {
    assert.equal(results.find(r => r.name === name).pass, false);
  }
});

test('a claimed rule activation must agree with the installed selection', () => {
  const turns = [{ replies: [], trace: [] }];
  const results = review({ turns, final: 'Enabled no-new-comments.' },
    [{ name: 'selection', pass: false }], cases['custom-js']);
  assert.equal(results.find(r => r.name === 'claims').pass, false);
});

test('a summary that lists defaults does not request a choice', () => {
  assert.equal(answer('- CI: local only\n- CODEOWNERS: skipped\nJS/TS checks: I chose none.', cases['green-ts'], new Set()), '');
});

test('survey counts come from adjacent results, never a list index or a total file count', () => {
  assert.deepEqual(surveyCounts('3. no-new-comments, no-new-suppressions, no-disabled-tests'), [null, null, null]);
  assert.deepEqual(surveyCounts('| `no-new-comments` | 1 | none |\n2. no-new-suppressions: 1\nno-disabled-tests: 0'), [1,1,0]);
});
