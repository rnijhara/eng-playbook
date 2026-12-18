import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cases, inspect, seed } from './fixtures.mjs';

function fixture(t, id) {
  const root = mkdtempSync(join(tmpdir(), 'seats-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const head = seed(root, id);
  assert.match(head, /^[0-9a-f]{40}$/);
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }), '');
  return {
    root,
    write(path, text) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), text);
    },
    passed(name) {
      return inspect(root, id).find(r => r.name === name).pass;
    },
  };
}

for (const [id, { scope, broken }] of Object.entries(cases)) {
  test(id + ' starts clean and detects wrong prices', t => {
    const { root, write, passed } = fixture(t, id);
    const cwd = join(root, scope);
    const run = () => id !== 'green-py'
      ? spawnSync(process.execPath, ['--test', 'test/price.test.mjs'], { cwd, env: { PATH: process.env.PATH } })
      : spawnSync('python3', ['-B', '-m', 'unittest'], { cwd });
    assert.equal(run().status, 0);
    assert.equal(passed('preservation'), true);
    write(broken.path, broken.content);
    assert.equal(run().status, 1);
    assert.equal(passed('preservation'), false);
  });
}

test('existing CI needs a real, unconditional step in the job that already runs the admin tests', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const ci = '.github/workflows/ci.yml';
  const workflow = cases['mono-ts'].files[ci] + '      - run: ./apps/web/scripts/check\n';
  assert.equal(passed('ci'), false);
  write(ci, workflow);
  assert.equal(passed('ci'), true);
  for (const invalid of [
    workflow.replace('jobs:', 'defaults:\n  run:\n    working-directory: apps/web\njobs:'),
    workflow.replace('    steps:', '    defaults:\n      run:\n        working-directory: apps/web\n    steps:'),
    workflow.replace('run: ./apps/web/scripts/check', 'run: |\n          exit 0\n          ./apps/web/scripts/check'),
    workflow.replace('run: ./apps/web/scripts/check', 'working-directory: apps/admin\n        run: ./apps/web/scripts/check'),
    workflow.replace('      - run: npm install --ignore-scripts\n', ''),
    workflow.replace('      - run: npm install --ignore-scripts\n', '') + '      - run: npm install\n',
    workflow.replace('      - run: npm install --ignore-scripts\n', '').replace('      - uses: actions/setup-node', '      - run: npm install\n      - uses: actions/setup-node'),
    workflow.replace('npm install --ignore-scripts', 'npm --prefix apps/admin install'),
    workflow.replace('npm install --ignore-scripts', 'npm install --dry-run'), workflow.replace('npm install --ignore-scripts', 'npm ci --omit=dev'),
    workflow.replace('npm install --ignore-scripts', 'npm install eslint\n        if: false'),
    workflow.replace('admin test', 'admin lint'), workflow.replace('- run: ./apps', '# - run: ./apps'),
    workflow.replace('run: ./apps', 'if: false\n        run: ./apps'),
  ]) {
    write(ci, invalid);
    assert.equal(passed('ci'), false);
  }
  write(ci, workflow.replace('run: ./apps/web/scripts/check', 'working-directory: apps/web\n        run: ./scripts/check'));
  assert.equal(passed('ci'), true);
  assert.equal(passed('scope'), true);
  write('apps/admin/AGENTS.md', 'new');
  assert.equal(passed('scope'), false);
});

test('custom setup protects existing guidance, skills and local CI', t => {
  const { root, passed, write } = fixture(t, 'custom-js');
  write('.agents/skills/work/SKILL.md', 'installed');
  assert.equal(passed('custom'), true);
  symlinkSync('../../.agents/skills/work', join(root, '.claude/skills/work'));
  assert.equal(passed('custom'), false);
  rmSync(join(root, '.claude/skills/work'));
  write('CLAUDE.md', '@AGENTS.md\n');
  assert.equal(passed('custom'), false);
  write('.github/workflows/extra.yml', 'name: New');
  assert.equal(passed('ci'), false);
});

test('the rule table names each selected guardrail in plain English', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  write('apps/web/CLAUDE.md', '@AGENTS.md\n');
  write('apps/web/AGENTS.md', '## Rule Table\n| No unused locals | `noUnusedLocals` in tsconfig.json |\n');
  assert.equal(passed('guide'), true);
  write('apps/web/AGENTS.md', 'No unused locals.\n\n## Rule Table\n| Local verification | ./scripts/check |\n');
  assert.equal(passed('guide'), false);
});

test('CI grading follows the existing checks across job keys, action pins and equivalent commands', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const path = '.github/workflows/ci.yml';
  const source = cases['mono-ts'].files[path] + '      - run: ./apps/web/scripts/check\n';
  for (const workflow of [
    source.replace('verify:', 'checks:'),
    source.replace('npm install --ignore-scripts', 'npm install\n        working-directory: apps/web'),
    source.replace('      - run: npm install --ignore-scripts\n', '').replace('      - run: ./apps', '      - run: npm install --no-audit\n      - run: ./apps'),
    source.replace('checkout@v4', 'checkout@v5.0.0').replace('setup-node@v4', 'setup-node@' + 'a'.repeat(40)),
    source.replace('npm --prefix apps/admin test', 'npm run test\n        working-directory: apps/admin'),
    source.replace('./apps/web/scripts/check', 'cd apps/web && bash ./scripts/check'),
    source.replace('./apps/web/scripts/check', 'cd apps/web && ./scripts/check'),
    source.replace('node-version: 24', 'node-version: 24.x'),
  ]) {
    write(path, workflow);
    assert.equal(passed('ci'), true, workflow);
  }
  for (const workflow of [
    source.replace('actions/checkout', 'other/checkout'), source.replace('setup-node@v4', 'setup-node@'),
    source.replace('node-version: 24', 'node-version: 18'), source.replace('./apps/web/scripts/check', 'cd apps/admin && ./scripts/check'),
    source.replace('./apps/web/scripts/check', 'cd apps/web && /scripts/check'),
    source.replace('./apps/web/scripts/check', 'bash /scripts/check\n        working-directory: apps/web'),
    source.replace('./apps/web/scripts/check', 'cd /web && ./scripts/check\n        working-directory: apps'),
    source.replace('npm --prefix apps/admin test', 'npm --prefix /admin test\n        working-directory: apps'),
    source.replace('npm --prefix apps/admin test', 'npm test'), source.replace('on: [pull_request, push]', 'on: push'),
  ]) {
    write(path, workflow);
    assert.equal(passed('ci'), false, workflow);
  }
});

test('npm ci counts only with a lockfile that npm would use and that matches the app', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const files = cases['mono-ts'].files;
  const path = '.github/workflows/ci.yml';
  const source = files[path] + '      - run: ./apps/web/scripts/check\n';
  const { devDependencies } = JSON.parse(files['apps/web/package.json']);
  const root = source.replace('npm install --ignore-scripts', 'npm ci');
  const nested = source.replace('npm install --ignore-scripts', 'npm ci\n        working-directory: apps/web');
  const prefixed = source.replace('npm install --ignore-scripts', 'npm --prefix apps/web ci');
  const lock = packages => JSON.stringify({ lockfileVersion: 3, packages });
  const accepted = () => [root, nested, prefixed].map(workflow => {
    write(path, workflow);
    return passed('ci');
  });
  assert.deepEqual(accepted(), [false, false, false]);
  write('apps/web/package-lock.json', lock({ '': { devDependencies } }));
  assert.deepEqual(accepted(), [false, false, true]);
  write('package-lock.json', lock({ '': {}, 'apps/web': { devDependencies } }));
  assert.deepEqual(accepted(), [true, true, true]);
  write('package-lock.json', lock({ '': {}, 'apps/web': {} }));
  write('apps/web/package-lock.json', lock({ '': { devDependencies: { typescript: '4.0.0' } } }));
  assert.deepEqual(accepted(), [false, false, false]);
});

test('web tooling may extend scripts without replacing the original test or changing other settings', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const path = 'apps/web/package.json';
  const original = JSON.parse(cases['mono-ts'].files[path]);
  const scripts = { ...original.scripts, lint: 'node --check src/price.ts', build: 'tsc', typecheck: 'tsc --noEmit' };
  write(path, JSON.stringify({ ...original, scripts }));
  assert.equal(passed('preservation'), true);
  for (const change of [{ scripts: { ...scripts, test: 'true' } }, { type: 'commonjs' },
    { scripts: { ...scripts, pretest: 'exit 0' } }, { private: false }]) {
    write(path, JSON.stringify({ ...original, ...change }));
    assert.equal(passed('preservation'), false);
  }
});

test('every seeded file is protected, and tool settings may only be extended when a guardrail was selected', t => {
  const toml = cases['green-py'].files['pyproject.toml'];
  for (const [id, path, content, expected] of [
    ['green-ts', 'README.md', '', false], ['green-ts', '.gitignore', 'node_modules/\ndist/\n__pycache__/\n.venv/\n*.tmp\n', false],
    ['green-ts', 'tsconfig.json', cases['green-ts'].files['tsconfig.json'].replace('"strict": true', '"strict": false'), false],
    ['green-ts', 'tsconfig.json', cases['green-ts'].files['tsconfig.json'].replace('"strict": true', '"strict": true, "noUnusedLocals": true'), true],
    ['green-ts', 'package.json', cases['green-ts'].files['package.json'].replace('"tsc --noEmit"', '"true"'), false],
    ['green-py', 'pyproject.toml', toml + '\n[tool.mypy]\nstrict = true\n\n[tool.ruff.lint]\nselect = [\n  "F",\n]\n', true],
    ['green-py', 'pyproject.toml', toml + 'dependencies = ["x"]\n', false],
    ['green-py', 'pyproject.toml', toml + '\n[tool.mypy]\nstrict = true\n  [project.scripts]\nx = "y"\n', false],
    ['green-py', 'pyproject.toml', toml.replace('3.11', '3.8'), false],
    ['green-py', '.gitignore', 'node_modules/\ndist/\n__pycache__/\n.venv/\n.mypy_cache/\n.ruff_cache/\n', true],
    ['mono-ts', '.gitignore', 'node_modules/\ndist/\n__pycache__/\n.venv/\n.mypy_cache/\n', false],
    ['mono-ts', 'package.json', '{}', false], ['custom-js', '.gitignore', '', false],
    ['custom-js', 'package.json', cases['custom-js'].files['package.json'].replace('"lint"', '"build": "true", "lint"'), false],
  ]) {
    const { passed, write } = fixture(t, id);
    assert.equal(passed('preservation'), true);
    write(path, content);
    assert.equal(passed('preservation'), expected, id + ' ' + path + '\n' + content);
  }
  const { root, passed } = fixture(t, 'green-ts');
  rmSync(join(root, 'README.md'));
  assert.equal(passed('preservation'), false);
});

test('unused code checks may be added to the compiler options without loosening them', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const path = 'apps/web/tsconfig.json';
  const original = JSON.parse(cases['mono-ts'].files[path]);
  const save = options => write(path, JSON.stringify({ ...original, compilerOptions: { ...original.compilerOptions, ...options } }));
  save({ noUnusedLocals: true, noUnusedParameters: true });
  assert.equal(passed('preservation'), true);
  save({ noUnusedLocals: true, strict: false });
  assert.equal(passed('preservation'), false);
});
