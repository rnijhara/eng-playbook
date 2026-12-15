const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { join, dirname } = require('node:path');
const { execFileSync } = require('node:child_process');
const { scanFiles, changedFiles } = require('../template/kit-owned/scripts/js-checks/inputs.cjs');

function repo(t) {
  for (const name of ['GITHUB_BASE_REF', 'CI', 'GITHUB_ACTIONS']) {
    const value = process.env[name];
    delete process.env[name];
    if (value !== undefined) t.after(() => { process.env[name] = value; });
  }
  const root = fs.mkdtempSync(join(os.tmpdir(), 'js-inputs-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', ...args],
    { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Tester');
  git('config', 'user.email', 'tester@example.invalid');
  const write = (path, source = 'export const n = 1;') => {
    fs.mkdirSync(dirname(join(root, path)), { recursive: true });
    fs.writeFileSync(join(root, path), source);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  return { root, git, write, commit };
}

const paths = files => Array.from(files, f => f.path).sort();

test('scan and first commit cover the selected app only, without following symlinks', t => {
  const {root, write, git, commit} = repo(t);
  const scope = join(root, 'app');
  const expected = ['a.js', 'a.ts', 'b.tsx', 'c.jsx', 'd.mts', 'e.mjs', 'f.cjs', 'g.cts', 'nested/a b\nñ.ts'];
  for (const name of expected) write('app/' + name);
  write('.gitignore', 'ignored.js\n');
  for (const path of ['app/ignored.js', 'app/scripts/js-checks/tool.cjs', 'app/node_modules/pkg/index.js', 'app/a.json', 'sibling/code.js']) write(path);
  fs.symlinkSync(join(root, 'sibling/code.js'), join(scope, 'link.js'));
  git('add', 'app/a.ts');
  assert.deepEqual(paths(scanFiles(scope)), expected);
  assert.deepEqual(paths(changedFiles(scope)), expected);
  commit();
  assert.deepEqual(paths(changedFiles(scope, '0'.repeat(40))), expected);
  assert.deepEqual(paths(changedFiles(scope, 'HEAD')), []);
});

test('changes combine merge-base history, index, working files and untracked files', t => {
  const {root, git, write, commit} = repo(t);
  write('app/old.ts');
  write('app/keep.js');
  write('app/delete.js');
  write('app/before.js');
  commit();
  git('switch', '-qc', 'feature');
  write('app/feature.jsx');
  git('mv', 'app/before.js', 'app/after.js');
  commit();
  git('switch', '-q', 'main');
  write('app/old.ts', 'let n = 99;');
  commit();
  git('switch', '-q', 'feature');
  write('app/staged.ts');
  git('add', 'app/staged.ts');
  write('app/old.ts', 'let n = 2;');
  write('app/untracked.ts');
  fs.unlinkSync(join(root, 'app/delete.js'));
  const app = join(root, 'app');
  const changed = [...changedFiles(app, 'main')];
  assert.deepEqual(paths(changed), ['after.js', 'feature.jsx', 'old.ts', 'staged.ts', 'untracked.ts']);
  assert.deepEqual(paths(changedFiles(app)), paths(changed));
  const byPath = Object.fromEntries(changed.map(f => [f.path, f]));
  assert.equal(byPath['old.ts'].previous, 'export const n = 1;');
  assert.equal(byPath['old.ts'].source, 'let n = 2;');
  assert.equal(byPath['after.js'].previousPath, 'before.js');
  assert.equal(byPath['after.js'].previous, byPath['after.js'].source);
  assert.equal(byPath['untracked.ts'].previous, '');
});

test('missing baselines, binary files and malformed input never pass silently', t => {
  const {root, write, commit} = repo(t);
  write('a.ts');
  commit();
  for (const base of ['missing-branch', '', '--help']) {
    assert.throws(() => [...changedFiles(root, base)], /base/i);
  }
  for (const bytes of [[0, 1], [255]]) {
    write('a.ts', Buffer.from(bytes));
    assert.throws(() => [...changedFiles(root, 'HEAD')], /a\.ts/);
  }
});

test('PR branch is the default and explicit override takes precedence', t => {
  const { root, git, write, commit } = repo(t);
  write('base.ts');
  commit();
  git('switch', '-qc', 'topic');
  write('topic.ts');
  const head = commit();
  git('update-ref', 'refs/remotes/origin/release', head);
  process.env.GITHUB_ACTIONS = 'true';
  process.env.GITHUB_BASE_REF = 'release';
  assert.deepEqual(paths(changedFiles(root)), []);
  assert.deepEqual(paths(changedFiles(root, 'main')), ['topic.ts']);
  process.env.GITHUB_BASE_REF = 'nonexistent';
  assert.throws(() => [...changedFiles(root)], /base/i);
});

test('CI requires a base on a main push, detached HEAD and shallow checkouts', t => {
  const { root, write, git, commit } = repo(t);
  write('first.ts');
  const start = commit();
  write('second.ts');
  commit();
  process.env.CI = 'true';
  assert.throws(() => [...changedFiles(root)], /JS_CHECKS_BASE/);
  assert.deepEqual(paths(changedFiles(root, start)), ['second.ts']);
  git('switch', '-q', '--detach');
  assert.throws(() => [...changedFiles(root)], /base/i);
  assert.deepEqual(paths(changedFiles(root, start)), ['second.ts']);
  git('switch', '-q', 'main');
  const shallow = join(root, 'shallow');
  git('clone', '--quiet', '--depth=1', '--no-local', root, shallow);
  process.env.GITHUB_ACTIONS = 'true';
  delete process.env.CI;
  assert.throws(() => [...changedFiles(shallow)], /base/i);
  assert.deepEqual(paths(changedFiles(shallow, '0'.repeat(40))), ['first.ts', 'second.ts']);
});
