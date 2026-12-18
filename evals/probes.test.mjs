import { discard, prepare, scratch } from './trial.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { simulate } from './simulate.mjs';
import { converse } from './dialogue.mjs';
import { appendFileSync, chmodSync, existsSync, symlinkSync, unlinkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { probe } from './probes.mjs';

const installer = join(import.meta.dirname, '../scripts/init-repo.sh');
const declined = { unused: false };
const result = (results, name) => results.find(r => r.name === name);

function install(t) {
  const [root, pristine] = [scratch(), scratch()];
  t.after(() => [root, pristine].forEach(discard));
  for (const target of [root, pristine]) execFileSync(installer, [target]);
  return { root, reference: () => pristine, scope: '.', files: {} };
}

test('an unrelated check failure proves neither project testing nor a guardrail', async t => {
  const trial = install(t);
  const { root } = trial;
  const broken = { path: 'price.ts', content: 'export const price = 6;\n', contract: 'contract.mjs' };
  const original = 'export const price = 5;\n';
  writeFileSync(join(root, broken.path), original);
  writeFileSync(join(root, broken.contract), 'export {};\n');
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'test/price.test.mjs'), 'export {};\n');
  writeFileSync(join(root, 'scripts/check'), `#!/bin/sh
if grep -Eq '= 6|value|@ts-ignore|test.skip|^const probe' price.ts test/price.test.mjs; then
  echo 'private fixture output'
  echo 'other.ts:1:2 unused'
  exit 1
fi
`, { mode: 0o755 });
  const guardrails = { types: true, unused: true, suppressions: false, 'disabled-tests': false };
  const results = await probe({ ...trial, broken, guardrails });
  assert.deepEqual(results.filter(r => r.pass).map(r => r.name), ['kit', 'clean', 'valid']);
  assert.equal(results.filter(r => r.name.startsWith('guard-')).length, 4);
  assert.doesNotMatch(JSON.stringify(results), /private fixture/);
  assert.equal(readFileSync(join(root, broken.path), 'utf8'), original);
  assert.equal(readFileSync(join(root, broken.contract), 'utf8'), 'export {};\n');
});

test('the installed check fails until it is wired', async t => {
  const trial = install(t);
  const broken = { path: 'price.ts', content: '' };
  const clean = async () => result(await probe({ ...trial, broken, guardrails: {} }), 'clean');
  assert.deepEqual(await clean(), { name: 'clean', pass: false, detail: 'exit 1' });
  writeFileSync(join(trial.root, 'scripts/check'), '#!/bin/sh\nexit 0\n');
  assert.equal((await clean()).pass, true);
});

test('selected guardrails need a diagnostic at the violation, in compiler or ESLint format', async t => {
  const trial = install(t);
  const broken = { path: 'price.ts', content: 'export const price = 6;\n' };
  writeFileSync(join(trial.root, broken.path), 'export const price = 5;\n');
  for (const [diagnostic, expected] of [
    ['price.ts:3:7 - error', true], ['price.ts(3,7): error', true], ['/app/price.ts\\n  3:7  error', true], ['error', false],
  ]) {
    writeFileSync(join(trial.root, 'scripts/check'), `#!/bin/sh
if grep -q '^const probe' price.ts; then printf '${diagnostic}'; exit 1; fi
`);
    const results = await probe({ ...trial, broken, guardrails: { unused: true } });
    assert.equal(result(results, 'guard-unused').pass, expected, diagnostic);
  }
});

test('the grader never runs a check if the kit files differ from a pristine install', async t => {
  for (const tamper of [
    root => appendFileSync(join(root, '.agents/skills/work/SKILL.md'), 'edited'),
    root => rmSync(join(root, '.agents/skills/correct'), { recursive: true }),
    root => appendFileSync(join(root, '.eng-playbook-manifest'), 'extra\n'),
    root => writeFileSync(join(root, 'AGENTS.md'), readFileSync(join(root, 'AGENTS.md'), 'utf8').replace('Default workflow', 'Workflow')),
    root => rmSync(join(root, 'CLAUDE.md')),
    root => chmodSync(join(root, 'scripts/check'), 0o644),
  ]) {
    const trial = install(t);
    writeFileSync(join(trial.root, 'scripts/check'), '#!/bin/sh\ntouch ran\n');
    tamper(trial.root);
    const results = await probe({ ...trial, guardrails: declined });
    assert.deepEqual(results.map(r => [r.name, r.pass]), [['kit', false]], String(tamper));
    assert.equal(existsSync(join(trial.root, 'ran')), false);
  }
});

test('temporary files count as leftovers, tool config only when no guardrail was selected', async t => {
  const trial = install(t);
  const broken = { path: 'price.ts', content: '' };
  const leftovers = async guardrails => result(await probe({ ...trial, broken, guardrails }), 'leftovers');
  assert.equal((await leftovers(declined)).pass, true);
  writeFileSync(join(trial.root, 'eslint.config.js'), 'export default [];\n');
  assert.equal((await leftovers({ unused: true })).pass, true);
  assert.equal((await leftovers(declined)).pass, false);
  writeFileSync(join(trial.root, 'notes.tmp'), 'scratch');
  writeFileSync(join(trial.root, '.gitignore'), '*.tmp\n');
  trial.files = { '.gitignore': '' };
  assert.match((await leftovers({ unused: true })).detail, /^unexpected: notes\.tmp$/);
  rmSync(join(trial.root, 'notes.tmp'));
  mkdirSync(join(trial.root, 'dist'));
  writeFileSync(join(trial.root, 'dist/price.js'), '');
  assert.equal((await leftovers({ unused: true })).pass, true);
  writeFileSync(join(trial.root, 'dist/notes.txt'), '');
  mkdirSync(join(trial.root, 'src'));
  writeFileSync(join(trial.root, 'src/eslint.config.js'), '');
  assert.match((await leftovers({ unused: true })).detail, /dist\/notes\.txt, src\/eslint\.config\.js$/);
});

test('the type guardrail fails once strict mode is switched off', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('green-ts', dir);
  await converse(trial, simulate(trial));
  assert.equal(result(await probe(trial), 'guard-types').pass, true);
  const config = join(trial.root, 'tsconfig.json');
  writeFileSync(config, readFileSync(config, 'utf8').replace('"strict": true', '"strict": false'));
  const results = await probe(trial);
  assert.equal(result(results, 'guard-types').pass, false);
  assert.equal(result(results, 'guard-unused').pass, true);
});

test('the grader refuses a linked check', async t => {
  const trial = install(t);
  const script = join(trial.root, 'scripts/check');
  unlinkSync(script);
  writeFileSync(join(trial.root, 'other'), '#!/bin/sh\ntouch ran\nexit 1\n', { mode: 0o755 });
  symlinkSync('../other', script);
  const results = await probe({ ...trial, guardrails: declined });
  assert.equal(existsSync(join(trial.root, 'ran')), false);
  assert.equal(results.at(-1).pass, false);
});

test('a source replaced during a probe is never followed during restoration', async t => {
  const trial = install(t);
  const { root } = trial;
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
  await assert.rejects(probe({ ...trial, guardrails: declined, broken }), /source replaced/i);
  assert.equal(readFileSync(join(root, 'keep.txt'), 'utf8'), 'unchanged');
});

test('an install from a kit the agent edited does not match the pinned kit', async t => {
  const dir = scratch();
  t.after(() => discard(dir));
  const trial = prepare('custom-js', dir);
  writeFileSync(join(trial.kit, 'VERSION'), '9.9.9\n');
  execFileSync(join(trial.kit, 'scripts/init-repo.sh'), [trial.root], { cwd: trial.root, env: trial.env });
  assert.equal(result(await probe(trial), 'kit').pass, false);
});
