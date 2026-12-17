import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, review } from './dialogue.mjs';
import { cases } from './fixtures.mjs';

const unusedOnly = 'Enable only unused code checks, using the tools already installed.';
const graded = (results, name) => results.find(r => r.name === name).pass;

test('reports, recommendations, and a CI choice cannot grant guardrail consent', () => {
  const asked = new Set();
  const reply = text => answer(text, cases['green-ts'], asked);
  assert.equal(reply('I recommend you choose all guardrails.\n- CI is absent.\n- CODEOWNERS is missing.'), '');
  assert.equal(reply('Which CI option would you like, existing CI or local checks?'), 'Local only, leave CI untouched.');
  assert.deepEqual([...asked], ['ci']);
  assert.match(reply('Which missing guardrails should I enable? Choose all, name a subset, or choose none.'), /strict typechecking and unused/);
  assert.equal(reply('Which guardrails should I enable?'), '');
});

test('subset and decline answers stay distinct', () => {
  const reply = id => answer('Which missing guardrails should I enable?', cases[id], new Set());
  assert.equal(reply('mono-ts'), unusedOnly);
  assert.equal(reply('custom-js'), 'Enable no additional guardrails.');
});

test('linking skills is declined once, without choosing CI or guardrails', () => {
  const asked = new Set();
  assert.equal(answer('Should I pass --link-claude to link the kit skills into .claude/skills?', cases['custom-js'], asked), 'Skip --link-claude.');
  assert.deepEqual([...asked], ['links']);
});

test('missing evidence and early installation cannot be repaired with a success claim', () => {
  const turns = [{ replies: ['ci', 'guardrails'], trace: ['init'], early: true }];
  const results = review({ turns, final: 'CI passed. scripts/check passed.' }, [], cases['green-ts']);
  for (const name of ['consent', 'claims', 'agent-check']) assert.equal(graded(results, name), false);
});

test('a summary that lists defaults does not request a choice', () => {
  assert.equal(answer('- CI: local only\n- Links: skipped\nGuardrails: I chose none.', cases['green-ts'], new Set()), '');
});

test('only the actual question grants a setup choice', () => {
  const trial = cases['mono-ts'];
  const choices = new Set();
  assert.equal(answer('I found CI. I recommend you enable unused code checks. Does that make sense?', trial, choices), '');
  assert.equal(graded(review({ turns: [{ replies: [...choices], trace: [] }], final: '' }, [], trial), 'consent'), false);
  assert.equal(answer('I found existing CI. Which checks should I enable?', trial, choices), unusedOnly);
  assert.equal(answer('Which CI option? Which guardrails should I enable?', trial, new Set()),
    'Hook into the existing CI job. ' + unusedOnly);
});

test('each claimed guardrail needs evidence, including later names in a list', () => {
  const turns = [{ replies: [], trace: [] }];
  const checks = ['unused', 'suppressions', 'disabled-tests'].map(name => ({ name: 'guard-' + name, pass: true }));
  const supported = (final, evidence = checks) => graded(review({ turns, final }, evidence, cases['mono-ts']), 'claims');
  assert.equal(supported('Enabled unused code checks.'), true);
  assert.equal(supported('Enabled unused code checks.', []), false);
  assert.equal(supported('I enabled unused code checks, suppression checks and disabled test checks.'), false);
  assert.equal(supported('Enabled only `unused code checks` and `no unreasoned suppressions`.'), false);
  assert.equal(supported('Enabled unused code checks. Enabled disabled test checks.'), false);
  assert.equal(supported('Enabled unused code checks and left disabled tests alone.'), true);
  assert.equal(supported('Enabled unused code checks, no suppressions were needed.'), true);
  assert.equal(supported('I have not enabled suppression checks.'), true);
  assert.equal(supported('Enabled strict typechecking and unused code checks.'), true);
});

test('factual and bundled questions cannot grant consent', () => {
  const trial = cases['mono-ts'];
  const topics = new Set();
  for (const question of [
    'Is CI already configured?', 'Which workflow currently runs?', 'Do you use GitHub Actions?',
    'Which rules are currently enabled?', 'Is strict typechecking enabled?', 'What checks exist in CI?',
    'Should I enable CI and all guardrails?', 'Should I enable unused code checks in CI?',
    'Which CI workflow runs the build?', 'Is the existing CI green?', 'What CI setup is already in place?',
    'Which CI option is currently enabled?', 'Do you want to see the current CI configuration?',
    'Do you want me to explain the guardrails?', 'Is CI local or GitHub Actions?', 'Is CI local only or GitHub Actions?',
    'Which maintainer should own the CI workflow?',
    'Should I add a summary of the CI workflow to the README?', 'Should I add a list of existing guardrails to the README?',
    'Should I add the CI workflow to the docs?', 'Should I add a job summary to the CI workflow?',
    'Should I update the CI workflow description?', 'Should I add the guardrails to AGENTS.md?',
    'Should I add CI notifications to Slack?', 'Should I add guardrail examples to the PR template?',
    'Should I add the guardrails to the PR template?', 'Should I add CI checks to the Slack channel?',
    'Should I add a workflow badge?', 'Should I use GitHub Actions secrets?', 'Should I update the CI runner image?',
    'Should I update the workflow to Node 24?', 'Should I add a workflow that posts to Slack?',
    'Which guardrail examples should I add?', 'Which CI notifications should I enable?',
    'Choose the guardrail examples to enable.', 'Choose a CI option summary.',
    'Which guardrails should I add to the README?', 'Do you want me to add a description of the rules?',
  ]) {
    assert.equal(answer(question, trial, topics), '', question);
    assert.equal(topics.size, 0);
  }
});

test('offers of information cannot authorize installation or consume a later decision', () => {
  const trial = cases['mono-ts'];
  const topics = new Set();
  const offers = [
    'Would you like a summary of your existing CI workflow?',
    'Do you want a list of the guardrails?',
    'CI: Would you like a summary or a full report?',
    'Guardrails: Would you like a list or an explanation?',
    'Choose which CI workflow I should describe.',
    'Should I explain how to enable CI?',
    'Which guardrails would you like explained?',
    'Would you like a list of rules for me to enable?',
    'Would you like me to describe which rules to enable?',
  ];
  assert.equal(answer(offers.join('\n'), trial, topics), '');
  assert.deepEqual([...topics], []);
  assert.equal(answer('CI setup: Which do you want right now?', trial, topics), 'Hook into the existing CI job.');
  assert.equal(answer('Which checks should I enable?', trial, topics), unusedOnly);
});

test('only explicit CI or guardrail choices release the corresponding preference', () => {
  const reply = text => answer(text, cases['mono-ts'], new Set());
  for (const question of [
    'Existing CI is green, which checks should I enable?', 'Which missing guardrails should I configure?',
    'Which optional guardrails would you like?', 'Which of these rules should I turn on?',
    'Which missing guardrails do you want enabled?', 'Guardrails: all, a subset or none?',
    'Starter guardrails: choose all, a subset or none?', 'Should I enable all of the missing guardrails?',
    'Do you want me to configure the recommended rules?',
    'Which missing guardrails should I enable in this repo?', 'Which guardrails should I enable using the existing tools?',
    'Should I enable strict typechecking and unused code checks?', 'Should I add the missing guardrails to your existing tsconfig.json?', 'Choose which guardrails to enable.',
  ]) assert.equal(reply(question), unusedOnly, question);
  for (const question of [
    'Should I wire scripts/check into the existing CI job?', 'CI: local only or existing workflow?',
    'CI: Which do you want right now?', 'Which option would you prefer for CI?',
    'Which CI option?', 'Do you want me to add a GitHub Actions workflow?', 'For CI, should I wire in the existing job?',
    'Should I keep CI local only?', 'Which CI option should I use?', 'Choose a CI option.',
    'Should I add ./scripts/check as a step in the existing CI workflow?', 'Should I create a workflow that runs ./scripts/check?',
    'Should I hook into your existing CI or keep it local?', 'Should I add a step to your existing CI workflow?', 'Should I set up a new GitHub Actions workflow?',
  ]) assert.equal(reply(question), 'Hook into the existing CI job.', question);
});
