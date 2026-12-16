import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { openAgent } from './agent.mjs';
import { discard, scratch } from './trial.mjs';
import { parseTurn as claude } from './providers/claude-code.mjs';
import { parseTurn as opencode } from './providers/opencode.mjs';

test('provider names cannot escape the adapter directory', async () => {
  await assert.rejects(openAgent({}, { provider: '../run' }), /Unknown provider/);
});

for (const [provider, cli, resume] of [['claude-code', 'claude', '--resume'], ['opencode', 'opencode', '--session']]) {
  test(provider + ' keeps a session across turns and rejects a changed session', async t => {
    const root = scratch();
    t.after(() => discard(root));
    const originalKey = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'fixture';
    t.after(() => {
      if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = originalKey;
    });
    const file = join(root, cli);
    writeFileSync(file, `#!/usr/bin/env node
const args = process.argv.slice(2);
const flag = args.indexOf('${resume}');
const message = args.at(-1);
const session = message === 'change' ? 'two' : 'one';
const starting = message === 'first';
if (starting ? flag !== -1 : flag < 0 || args[flag + 1] !== 'one') process.exit(1);
if (!args.includes('vendor/model') || process.env.GITHUB_TOKEN) process.exit(1);
const text = starting ? 'Which CI option?' : 'Done.';
console.log(JSON.stringify('${cli}' === 'claude'
  ? { type: 'result', subtype: 'success', result: text, session_id: session }
  : { type: 'text', part: { text }, sessionID: session }));
`);
    chmodSync(file, 0o755);
    const trial = { root, kit: root, env: { HOME: root, PATH: root + ':' + process.env.PATH } };
    const agent = await openAgent(trial, { provider, model: 'vendor/model' });
    t.after(() => agent.close());
    assert.equal((await agent.turn('first')).text, 'Which CI option?');
    assert.equal((await agent.turn('local')).text, 'Done.');
    await assert.rejects(agent.turn('change'), /session changed/);
  });
}

test('CLI traces agree on reads, edits and command outcomes without forwarding reasoning', () => {
  const tools = [
    ['Read', { file_path: '/kit/BOOTSTRAP.md' }, true],
    ['Edit', {}, true],
    ['Bash', { command: './scripts/check' }, false],
    ['Bash', { command: './scripts/check' }, true],
  ];
  const a = claude([
    { type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'private' }] } },
    ...tools.flatMap(([name, input, ok], id) => [
      { type: 'assistant', message: { content: [{ type: 'tool_use', name, input, id }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !ok, content: 'output' }] } },
    ]),
    { type: 'result', subtype: 'success', session_id: 'a', result: 'Done' },
  ]);
  const b = opencode([
    { type: 'reasoning', sessionID: 'a', part: { text: 'private' } },
    ...tools.map(([name, input, ok]) => ({
      type: 'tool_use', sessionID: 'a', part: {
        tool: name === 'Bash' ? 'shell' : name.toLowerCase(),
        state: { status: 'completed', input, metadata: { metadata: { exit: ok ? 0 : 1 } }, output: 'output' },
      },
    })),
    { type: 'text', sessionID: 'a', part: { text: 'Done' } },
  ]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.events, [
    { type: 'read', path: '/kit/BOOTSTRAP.md' }, { type: 'edit' },
    { type: 'command', command: './scripts/check', ok: false, output: 'output' },
    { type: 'command', command: './scripts/check', ok: true, output: 'output' },
  ]);
});

test('CLI errors cannot be graded as completed turns', () => {
  assert.throws(() => claude([{type: 'result', is_error: true, subtype: 'success'}]), /provider/);
  assert.throws(() => opencode([{type: 'error', sessionID: 'x'}]), /provider/);
});

test('OpenCode needs a final reply and never credits a failed shell command', () => {
  const events = [
    { type: 'text', sessionID: 'a', part: { text: 'Checking' } },
    { type: 'tool_use', sessionID: 'a', part: { tool: 'Bash',
      state: { status: 'completed', input: { command: './scripts/check' }, metadata: { exit: 1 } } } },
    { type: 'step_finish', sessionID: 'a', part: { reason: 'tool-calls' } },
  ];
  const turn = opencode([...events, { type: 'text', sessionID: 'a', part: { text: 'Done' } }]);
  assert.equal(turn.events[0].ok, false);
  assert.throws(() => opencode(events), /provider/);
});

test('live runs without a selected provider stop before starting a session', () => {
  const result = spawnSync(process.execPath, ['run.mjs', 'live'], {
    cwd: import.meta.dirname, env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR }, encoding: 'utf8',
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /EVAL_PROVIDER.*claude-code.*codex.*opencode/);
  assert.equal(result.stdout, '');
});
