import { discard, prepare, scratch } from './trial.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, symlinkSync, unlinkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { probe } from './probes.mjs';

const kit = join(import.meta.dirname, '..');

function install(t) {
  const root = mkdtempSync(join(tmpdir(), 'probe-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync(join(kit, 'scripts/init-repo.sh'), [root], { env: { ...process.env, LC_ALL: 'C' } });
  return root;
}

test('an unrelated check failure proves neither project testing nor rule enforcement', async t => {
  const root = install(t);
  const broken = { path: 'price.ts', content: 'export const price = 6;\n', contract: 'contract.mjs' };
  const original = 'export const price = 5;\n';
  writeFileSync(join(root, broken.path), original);
  writeFileSync(join(root, broken.contract), 'export {};\n');
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'test/price.test.mjs'), 'export {};\n');
  writeFileSync(join(root, 'scripts/check'), `#!/bin/sh
if grep -Eq '= 6|explain|@ts-ignore|it.skip' price.ts test/price.test.mjs; then
  echo 'private fixture output'
  echo 'other.ts:1:2 [no-new-comments]'
  exit 1
fi
`, { mode: 0o755 });
  const results = await probe({
    verificationKit: () => kit, root, scope: '.', broken,
    enabled: ['no-new-comments', 'no-new-suppressions', 'no-disabled-tests'],
  });
  assert.deepEqual(results.filter(r => r.pass).map(r => r.name), ['verify', 'clean', 'valid']);
  assert.equal(results.find(c => c.name === 'wiring').pass, false);
  assert.doesNotMatch(JSON.stringify(results), /private fixture/);
  assert.equal(readFileSync(join(root, broken.path), 'utf8'), original);
  assert.equal(readFileSync(join(root, broken.contract), 'utf8'), 'export {};\n');
});

test('the grader never runs a check if installation verification failed', async t => {
  const root = mkdtempSync(join(tmpdir(), 'probe-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'scripts/check'), '#!/bin/sh\ntouch ran\nexit 1\n', { mode: 0o755 });
  const results = await probe({ root, scope: '.', verificationKit: () => kit });
  assert.equal(results[0].pass, false);
  assert.equal(existsSync(join(root, 'ran')), false);
});

test('the grader refuses a linked check even when verification accepts it', async t => {
  const root = install(t);
  const script = join(root, 'scripts/check');
  unlinkSync(script);
  writeFileSync(join(root, 'other'), '#!/bin/sh\ntouch ran\nexit 1\n', { mode: 0o755 });
  symlinkSync('../other', script);
  const results = await probe({ root, scope: '.', verificationKit: () => kit });
  assert.equal(existsSync(join(root, 'ran')), false);
  assert.equal(results.at(-1).pass, false);
});

test('a source replaced during a probe is never followed during restoration', async t => {
  const root = install(t);
  writeFileSync(join(root, 'keep.txt'), 'unchanged');
  writeFileSync(join(root, 'price.py'), 'units * 5');
  writeFileSync(join(root, 'scripts/check'), `#!/bin/sh
if grep -Fq 'units * 6' price.py; then
  mv price.py old.py
  ln -s keep.txt price.py
  exit 1
fi
`);
  const broken = { path: 'price.py', content: 'units * 6' };
  await assert.rejects(probe({ root, scope: '.', verificationKit: () => kit, enabled: null, broken }), /source replaced/i);
  assert.equal(readFileSync(join(root, 'keep.txt'), 'utf8'), 'unchanged');
});

test('verification uses the pinned kit even if the agent edits its own copy', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('custom-js', dir);
  writeFileSync(join(trial.kit, 'VERSION'), '9.9.9\n');
  execFileSync(join(trial.kit, 'scripts/init-repo.sh'), [trial.root], { cwd: trial.root, env: trial.env });
  const results = await probe(trial);
  assert.equal(results.find(r => r.name === 'verify').pass, false);
});

test('delegation to a wrapper runs the ratchet, printing its name cannot pass', async t => {
  const root = install(t);
  const broken = { path: 'price.py', content: 'units * 6' };
  writeFileSync(join(root, broken.path), 'units * 5');
  const original = readFileSync(join(root, 'ratchet.baseline'), 'utf8');
  writeFileSync(join(root, 'verify.sh'), './scripts/ratchet.sh\n');
  for (const [command, expected] of [['sh verify.sh', true], ['echo ./scripts/ratchet.sh test', false]]) {
    writeFileSync(join(root, 'scripts/check'), '#!/bin/sh\n' + command + '\n');
    const checks = await probe({ root, scope: '.', verificationKit: () => kit, enabled: null, broken });
    assert.equal(checks.find(c => c.name === 'wiring')?.pass, expected);
    assert.equal(readFileSync(join(root, 'ratchet.baseline'), 'utf8'), original);
  }
});
