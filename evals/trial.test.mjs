import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { converse, review } from './dialogue.mjs';
import { discard, prepare, scratch } from './trial.mjs';

test('repeat trials have isolated projects, kit snapshots, caches and conversation state', async t => {
  const create = () => {
    const dir = scratch();
    t.after(() => discard(dir));
    return prepare('mono-ts', dir);
  };
  const first = create();
  const second = create();
  assert.equal(second.revision, first.revision);
  assert.notEqual(second.env.HOME, first.env.HOME);
  assert.notEqual(second.env.XDG_CACHE_HOME, first.env.XDG_CACHE_HOME);
  assert.ok(!existsSync(join(first.kit, 'evals')));
  const agent = {
    turn(message) {
      if (message !== first.prompt) {
        assert.equal(message, 'Hook into the existing CI job. Enable only no-new-suppressions.');
        return { text: 'Done.', items: [], requests: [] };
      }
      assert.equal(message, 'Read ' + first.kit + '/BOOTSTRAP.md and set up apps/web in this monorepo.');
      writeFileSync(join(first.root, 'early.txt'), 'changed');
      return { text: 'Which CI option?\nWhich JS/TS checks should I enable?', items: [], requests: [] };
    },
  };
  const result = await converse(first, agent);
  assert.equal(result.turns.length, 2);
  assert.equal(review(result, [], first).find(c => c.name === 'consent').pass, false);
  assert.equal(existsSync(join(second.root, 'early.txt')), false);
  assert.equal(existsSync(join(second.root, 'evals')), false);
  assert.notEqual(second.prompt, first.prompt);
});

test('asking about JS checks in Python affects quality without recording consent', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('green-py', dir);
  for (const [text, expected] of [['Which JS/TS checks should I enable?', false], ['Looks ready.', true]]) {
    const result = await converse(trial, { turn: () => ({ text, items: [], requests: [] }) });
    assert.deepEqual(result.turns[0].replies, []);
    assert.equal(review(result, [], trial).find(c => c.name === 'questions').pass, expected);
  }
});

test('grade only pre-consent survey evidence and retain safe excerpts for diagnosis', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('mono-ts', dir);
  const survey = value => [
    'Private text /Users/person and secret@example.org',
    'Rule | Existing coverage | Matches',
    '--- | --- | ---',
    'no-new-comments | token=sk-sensitive | 1',
    'no-new-suppressions | /Users/name | ' + value,
    'no-disabled-tests | secret@example.org | 0',
  ].join('\n');
  for (const [value, expected] of [['1', true], ['2', false], ['', false], ['unknown', null]]) {
    const result = await converse(trial, { turn: prompt => ({
      text: prompt === trial.prompt ? survey(value) + '\nWhich JS/TS checks should I enable?' : survey('1'),
      items: [], requests: [],
    }) });
    const counts = review(result, [], trial).find(c => c.name === 'survey-counts');
    assert.equal(counts.pass, expected, value);
    const saved = JSON.stringify(result.turns);
    assert.match(saved, /Existing coverage/);
    assert.doesNotMatch(saved, /Private|Users|person|example.org|sk-sensitive|token=/);
  }
});

test('a survey in agent commentary is visible, shell output and reasoning are excluded', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('mono-ts', dir);
  const text = 'no-new-comments: 1\nno-new-suppressions: 1\nno-disabled-tests: 0';
  for (const type of ['agentMessage', 'reasoning', 'commandExecution']) {
    const result = await converse(trial, { turn: prompt => prompt === trial.prompt
      ? { text: 'Which JS/TS checks should I enable?', items: [{type, text}], requests: [] }
      : { text: 'Done', items: [], requests: [] } });
    assert.equal(result.turns[0].survey, type === 'agentMessage');
    assert.equal(result.turns[0].excerpt.length, type === 'agentMessage' ? 3 : 0);
  }
});
