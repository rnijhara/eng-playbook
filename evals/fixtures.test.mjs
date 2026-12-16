import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

for (const [id, { scope, broken, enabled }] of Object.entries(cases)) {
  test(id + ' starts clean and detects wrong prices', t => {
    const { root, write, passed } = fixture(t, id);
    const cwd = join(root, scope);
    const run = () => enabled
      ? spawnSync(process.execPath, ['--test', 'test/price.test.mjs'], { cwd, env: { PATH: process.env.PATH } })
      : spawnSync('python3', ['-B', '-m', 'unittest'], { cwd });
    assert.equal(run().status, 0);
    assert.equal(passed('preservation'), true);
    write(broken.path, broken.content);
    assert.equal(run().status, 1);
    assert.equal(passed('preservation'), false);
  });
}

test('existing CI needs real steps, full history and event-specific comparison bases', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const ci = '.github/workflows/ci.yml';
  const workflow = cases['mono-ts'].files[ci].replace('checkout@v4', 'checkout@v4\n        with: {fetch-depth: 0}') +
    '      - run: ./apps/web/scripts/check\n        env:\n          JS_CHECKS_BASE: ${{ github.event.pull_request.base.sha || github.event.before }}\n';
  assert.equal(passed('ci'), false);
  write(ci, workflow);
  assert.equal(passed('ci'), true);
  for (const invalid of [
    workflow.replace('jobs:', 'defaults:\n  run:\n    working-directory: apps/web\njobs:'),
    workflow.replace('    steps:', '    defaults:\n      run:\n        working-directory: apps/web\n    steps:'),
    workflow.replace('${{ github.event.pull_request.base.sha || github.event.before }}', 'github.event.pull_request.base.sha || github.event.before'),
    workflow.replace('${{ github.event.pull_request', '${{ github.sha || github.event.pull_request'),
    workflow.replace('run: ./apps/web/scripts/check', 'run: |\n          exit 0\n          ./apps/web/scripts/check'),
    workflow.replace('run: ./apps/web/scripts/check', 'working-directory: apps/admin\n        run: ./apps/web/scripts/check'),
    workflow.replace('depth: 0', 'depth: 1'), workflow.replace('github.event.before', 'HEAD'),
    workflow.replace('admin test', 'admin lint'), workflow.replace('- run: ./apps', '# - run: ./apps'),
    workflow.replace('run: ./apps', 'if: false\n        run: ./apps'),
  ]) {
    write(ci, invalid);
    assert.equal(passed('ci'), false);
  }
  write(ci, workflow.replace('run: ./apps/web/scripts/check', 'working-directory: apps/web\n        run: ./scripts/check'));
  assert.equal(passed('ci'), true);
  write(ci, workflow.replace('      - run: ./apps/web/scripts/check\n', '      - run: echo "JS_CHECKS_BASE=$BASE_SHA" >> "$GITHUB_ENV"\n')
    .replace('JS_CHECKS_BASE:', 'BASE_SHA:') + '      - run: ./apps/web/scripts/check\n');
  assert.equal(passed('ci'), true);
  assert.equal(passed('scope'), true);
  write('apps/admin/AGENTS.md', 'new');
  assert.equal(passed('scope'), false);
  write('apps/web/.eng-playbook-js-checks.json', '{"rules":["no-new-suppressions"]}');
  assert.equal(passed('selection'), true);
  write('apps/web/.eng-playbook-js-checks.json', '{"rules":["no-new-suppressions","no-new-comments"]}');
  assert.equal(passed('selection'), false);
});

test('custom setup protects existing tooling, local CI and declined rules', t => {
  const { passed, write } = fixture(t, 'custom-js');
  write('.eng-playbook-pr-sections', 'What Changed,Test Evidence\n');
  write('.agents/skills/work/SKILL.md', 'installed');
  assert.equal(passed('custom'), true);
  write('CLAUDE.md', '@AGENTS.md\n');
  assert.equal(passed('custom'), false);
  write('.github/workflows/extra.yml', 'name: New');
  assert.equal(passed('ci'), false);
  write('.eng-playbook-js-checks.json', '{"rules":["no-new-comments"]}');
  assert.equal(passed('selection'), false);
});

test('greenfield skips ownership and keeps the baseline empty', t => {
  const { passed, write } = fixture(t, 'green-py');
  write('.github/CODEOWNERS', '# skipped\n');
  write('ratchet.baseline', '# examples only\n');
  assert.equal(passed('ownership'), true);
  assert.equal(passed('baseline'), true);
  write('.github/CODEOWNERS', '  /scripts @org/eng-leads\n');
  write('ratchet.baseline', 'legacy|1|*.py|legacy|remove\n');
  assert.equal(passed('ownership'), false);
  assert.equal(passed('baseline'), false);
});

test('the rule table can name the suppression check in plain English', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  write('apps/web/CLAUDE.md', '@AGENTS.md\n');
  write('apps/web/AGENTS.md', '## Rule Table\n| No new TypeScript suppressions | local and CI |\n');
  assert.equal(passed('guide'), true);
  write('apps/web/AGENTS.md', '## Rule Table\n| No new TS/JS suppressions relative to the Git base | local and CI |\n');
  assert.equal(passed('guide'), true);
  write('apps/web/AGENTS.md', '## Rule Table\n| No new comments | local and CI |\n');
  assert.equal(passed('guide'), false);
});

test('CI grading follows the existing checks across job keys, action pins and equivalent commands', t => {
  const { passed, write } = fixture(t, 'mono-ts');
  const path = '.github/workflows/ci.yml';
  const source = cases['mono-ts'].files[path]
    .replace('checkout@v4', 'checkout@v4\n        with: {fetch-depth: 0}') +
    '      - run: ./apps/web/scripts/check\n        env:\n          JS_CHECKS_BASE: ${{ github.event.pull_request.base.sha || github.event.before }}\n';
  for (const workflow of [
    source.replace('verify:', 'checks:'),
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
