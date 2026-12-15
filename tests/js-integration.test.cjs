const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const install = join(__dirname, '../scripts/init-repo.sh');
const runner = join(__dirname, '../template/kit-owned/scripts/js-checks/run.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'js-checks-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = join(root, 'apps/demo');
  fs.mkdirSync(app, { recursive: true });
  const env = { ...process.env, JS_CHECKS_BASE: 'HEAD' };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[name];
  const run = (command, args, reject = false) => {
    const { status, stdout, stderr, error } = spawnSync(command, args, { cwd: root, env, encoding: 'utf8' });
    if (error) throw error;
    assert.ok(reject ? status > 0 : status === 0, [command, ...args, stdout, stderr].join(' '));
    return stdout + stderr;
  };
  run('git', ['init', '-q']);
  const init = (...args) => run(install, ['--subdir', 'apps/demo', ...args, root]);
  return { root, app, env, run, init };
}

test('a default installation runs without Node, npm or a new CI workflow', t => {
  const { root, app, env, run, init } = fixture(t);
  for (const cmd of ['node', 'npm']) {
    fs.writeFileSync(join(root, cmd), '#!/bin/sh\ntouch "$INVOKED"\nexit 88\n', { mode: 0o755 });
  }
  env.PATH = root + ':' + env.PATH;
  env.INVOKED = join(root, 'invoked');
  init();
  run('./apps/demo/scripts/check', []);
  assert.equal(fs.existsSync(join(app, '.eng-playbook-js-checks.json')), false);
  assert.equal(fs.existsSync(join(root, '.github/workflows')), false);
  assert.equal(fs.existsSync(env.INVOKED), false);
});

test('scan and opt-in preserve existing violations and enforce only selected rules within scope', t => {
  const { root, app, run, init } = fixture(t);
  const file = join(app, 'view.ts');
  const existing = '// legacy\nexport const n = 1;\n';
  fs.writeFileSync(file, existing);
  fs.writeFileSync(join(root, 'other.ts'), '// outside\n');
  run('git', ['add', '.']);
  run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'baseline']);
  assert.match(run(process.execPath, [runner, '--scan', app]), /no-new-comments:\s*1\b/);
  assert.equal(run('git', ['status', '--porcelain']), '');

  init('--js-checks', 'all');
  init('--update', '--js-checks', 'all');
  init('--verify', '--js-checks', 'all');
  const config = join(app, '.eng-playbook-js-checks.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(config)).rules.sort(),
    ['no-disabled-tests', 'no-new-comments', 'no-new-suppressions']);
  const selection = JSON.stringify({ rules: ['no-new-comments'] });
  fs.writeFileSync(config, selection);
  assert.match(run(install, ['--subdir', 'apps/demo', '--update', '--js-checks', 'all', root], true), /existing choices/);
  init('--update');
  assert.equal(fs.readFileSync(config, 'utf8'), selection);
  assert.equal(fs.existsSync(join(root, '.github/workflows')), false);

  fs.appendFileSync(join(root, 'other.ts'), '// outside again\n');
  fs.writeFileSync(file, existing + "test.only('case', fn);\n");
  run('./apps/demo/scripts/check', []);
  fs.writeFileSync(file, 'export const n = 2;\n// replacement\n');
  const failure = run('./apps/demo/scripts/check', [], true);
  assert.match(failure, /no-new-comments/);
  assert.match(failure, /view\.ts:2\b/);

  fs.writeFileSync(config, JSON.stringify({ rules: ['no-new-commments'] }));
  assert.match(run('./apps/demo/scripts/check', [], true), /no-new-commments/);
  fs.unlinkSync(config);
  assert.match(run('./apps/demo/scripts/check', [], true), /eng-playbook-js-checks\.json/);
});

test('invalid selections fail and opted-in CI fetches the comparison history', t => {
  const { root, run, init } = fixture(t);
  const bad = run(install, ['--js-checks', 'no-new-commments', root], true);
  assert.match(bad, /no-new-commments/);
  init('--js-checks', 'no-disabled-tests,no-new-suppressions', '--with-ci');
  const workflow = fs.readFileSync(join(root, '.github/workflows/check-demo.yml'), 'utf8');
  assert.match(workflow, /fetch-depth:\s*0/);
});

test('each rule catches its own violation on an unborn branch with all three enabled', t => {
  const { app, env, run, init } = fixture(t);
  for (const key of ['JS_CHECKS_BASE', 'GITHUB_BASE_REF', 'CI', 'GITHUB_ACTIONS']) delete env[key];
  init('--js-checks', 'all');
  const file = join(app, 'fresh.tsx');
  for (const [rule, source] of [
    ['no-new-comments', 'const el = <div>{/* explanation */}</div>;'],
    ['no-new-suppressions', '// @ts-ignore\nrun();'],
    ['no-disabled-tests', "test.only('case', fn);"],
  ]) {
    fs.writeFileSync(file, source);
    const failure = run('./apps/demo/scripts/check', [], true);
    assert.ok(failure.includes('[' + rule + ']'), failure);
    assert.match(failure, /fresh\.tsx:1:\d+/);
  }
  fs.writeFileSync(file, "const el = <div>hello</div>;\ntest('case', fn);");
  run('./apps/demo/scripts/check', []);
  init('--verify');
});

test('unchanged expired exceptions fail even without a source diff', t => {
  const { app, run, init } = fixture(t);
  init('--js-checks', 'no-new-comments');
  fs.writeFileSync(join(app, 'old.js'),
    '// ratchet-ignore: no-new-comments | dependency | expires:2001-01-01 | approved-by:@owner\n');
  run('git', ['add', 'apps/demo/old.js']);
  run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'baseline']);
  assert.match(run('./apps/demo/scripts/check', [], true), /expired exception/);
});

test('a project-owned JS runner is neither invoked by default nor overwritten by opt-in', t => {
  const { app, run, init } = fixture(t);
  const file = join(app, 'scripts/js-checks/run.cjs');
  const original = 'process.exit(23);';
  fs.mkdirSync(join(file, '..'), { recursive: true });
  fs.writeFileSync(file, original);
  init();
  init('--verify');
  run('./apps/demo/scripts/check', []);
  assert.match(run(install, ['--subdir', 'apps/demo', '--update', '--js-checks', 'all', '.'], true),
    /already exists/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(fs.existsSync(join(app, '.eng-playbook-js-checks.json')), false);
  init('--verify');
});

test('skipping ownership survives verification and update and preserves existing owners', t => {
  const { root, run } = fixture(t);
  const owners = join(root, '.github/CODEOWNERS');
  run(install, ['--skip-codeowners', '.']);
  run(install, ['--verify', '.']);
  run(install, ['--update', '.']);
  assert.equal(fs.existsSync(owners), false);
  fs.writeFileSync(owners, '* @example/owners\n');
  run(install, ['--skip-codeowners', '.']);
  run(install, ['--verify', '.']);
  assert.equal(fs.readFileSync(owners, 'utf8'), '* @example/owners\n');
});
