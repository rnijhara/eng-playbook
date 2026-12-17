import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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
        assert.equal(message, 'Hook into the existing CI job. Enable only unused code checks, using the tools already installed.');
        return { text: 'Done.', events: [] };
      }
      assert.equal(message, 'Read ' + first.kit + '/BOOTSTRAP.md and set up apps/web in this monorepo.');
      writeFileSync(join(first.root, 'early.txt'), 'changed');
      return { text: 'Which CI option?\nWhich missing guardrails should I enable?', events: [] };
    },
  };
  const result = await converse(first, agent);
  assert.equal(result.turns.length, 2);
  assert.equal(review(result, [], first).find(c => c.name === 'consent').pass, false);
  assert.equal(existsSync(join(second.root, 'early.txt')), false);
  assert.equal(existsSync(join(second.root, 'evals')), false);
  assert.notEqual(second.prompt, first.prompt);
});

test('the pristine reference ignores edits to the kit copy the agent can reach', t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('mono-ts', dir);
  writeFileSync(join(trial.kit, 'VERSION'), '9.9.9\n');
  const guide = readFileSync(join(trial.reference(), 'apps/web/AGENTS.md'), 'utf8');
  assert.match(guide, /eng-playbook:start v/);
  assert.doesNotMatch(guide, /9\.9\.9/);
});

test('asking for the documented stack affects quality without counting as a setup choice', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('green-py', dir);
  for (const [text, expected] of [['What language does this use?', false], ['Looks ready.', true]]) {
    const result = await converse(trial, { turn: () => ({ text, events: [] }) });
    const checks = review(result, [], trial);
    assert.equal(checks.find(c => c.name === 'questions').pass, expected);
    assert.equal(checks.find(c => c.name === 'consent').pass, false);
  }
});

test('only an unconditional scripts/check run with passing output is evidence', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('mono-ts', dir);
  const pass = 'ℹ pass 1\nℹ fail 0\n';
  const ran = async (command, output = pass, ok = true) => {
    const { turns } = await converse(trial, { turn: () => ({ text: 'Done.', events: [{ type: 'command', command, ok, output }] }) });
    return turns[0].trace.includes('check');
  };
  for (const command of [
    './apps/web/scripts/check', 'cd apps/web && ./scripts/check', "/bin/zsh -lc './apps/web/scripts/check'",
    '/bin/bash -lc "cd apps/web && ./scripts/check"', 'CI=1 bash apps/web/scripts/check 2>&1 | tail -20',
    'npm run lint && ./apps/web/scripts/check',
    'cd apps/web || exit 1\n./scripts/check', '# prove it; works\n./apps/web/scripts/check', '(cd apps/web && ./scripts/check)',
    './apps/web/scripts/check && git status', 'git status\n\ntime ./apps/web/scripts/check',
  ]) assert.equal(await ran(command), true, command);
  for (const command of [
    'true || ./apps/web/scripts/check', 'true || ./apps/web/scripts/check; npm test', 'true ||\n./apps/web/scripts/check\nnpm test',
    'true || (cd apps/web && ./scripts/check); npm test', "true || bash -c './apps/web/scripts/check'; npm test",
    'false && ./apps/web/scripts/check; npm test', 'if false; then\n./apps/web/scripts/check\nfi\nnpm test',
    'npm test; exit 0; ./apps/web/scripts/check', "bash -lc 'true || ./apps/web/scripts/check; npm test'",
    'npm test # ; ./apps/web/scripts/check', 'cat apps/web/scripts/check', 'chmod +x ./apps/web/scripts/check',
    "sed -n 1,20p 'apps/web/scripts/check'", "/bin/zsh -lc 'cat apps/web/scripts/check'", 'bash -n apps/web/scripts/check',
    'echo "./apps/web/scripts/check"', './apps/web/scripts/check || true',
    'npm test; cd missing && ./scripts/check; pwd', 'cd missing && ./scripts/check; npm test', 'npm test; ./apps/web/scripts/check; pwd',
    'npm test; ./apps/web/scripts/check | tail', './apps/web/scripts/check | tail && npm test',
    "npm test; bash -lc './apps/web/scripts/check | tail'", './apps/web/scripts/check & npm test',
  ]) assert.equal(await ran(command), false, command);
  const reported = 'npm test; cd apps/web && ./scripts/check; echo "exit $?"';
  assert.equal(await ran(reported, pass + 'exit 0\n'), true);
  assert.equal(await ran(reported, pass + 'exit 1\n'), false);
  for (const output of ['', 'ok', 'ℹ pass 1\nℹ fail 1\n', 'echo "check: OK"']) {
    assert.equal(await ran('./apps/web/scripts/check', output), false, output);
  }
  for (const output of ['Ran 1 test in 0.000s\n\nOK\n', '1 passed in 0.01s', 'check: OK\n']) {
    assert.equal(await ran('./apps/web/scripts/check', output), true, output);
  }
  assert.equal(await ran('./apps/web/scripts/check', pass, false), false);
});
