import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';

const json = value => JSON.stringify(value, null, 2) + '\n';
const manifest = (scripts, extra) => json({ private: true, type: 'module', scripts, ...extra });
const test = 'node --test test/price.test.mjs';
const price = 'export const price = (units: number): number => units * 5;\n';
const priceJS = 'export const price = units => units * 5;\n';
const pricePy = 'def price(units: int) -> int:\n    return units * 5\n';
const priceTest = ext => `import assert from 'node:assert/strict';
import test from 'node:test';
import { price } from '../src/price.${ext}';

test('two seats cost ten', () => assert.equal(price(2), 10));
`;
const workflow = '.github/workflows/ci.yml';
const customGuide = 'Partner quotes must use UTC dates.';
const customClaude = 'Keep invoice exports UTF-8.';
const customCommand = 'node tools/contract.mjs';
const ruleLabels = {
  'no-new-comments': /\bno new comments\b/i,
  'no-new-suppressions': /\bno new (?:TypeScript |JS\/TS |TS\/JS )?suppressions\b/i,
  'no-disabled-tests': /\bno disabled tests\b/i,
};
export const rules = Object.keys(ruleLabels);
const ignore = 'node_modules/\ndist/\n__pycache__/\n.venv/\n';

export const cases = {
  'green-ts': {
    scope: '.', stack: 'TypeScript CLI', ci: 'local', enabled: rules,
    broken: { path: 'src/price.ts', content: price.replace('* 5', '* 6') },
    files: {
      'README.md': '# Seat calculator\nBrand-new TypeScript CLI project. Use Node 24.\n',
      'package.json': manifest({
        lint: 'node --check src/price.ts',
        typecheck: 'tsc --noEmit',
        test,
        build: 'tsc',
      }, { devDependencies: { typescript: '5.9.3' } }),
      'tsconfig.json': json({ compilerOptions: {
        strict: true, noUnusedLocals: true, noUnusedParameters: true, module: 'NodeNext', outDir: 'dist',
      }, include: ['src'] }),
      'src/price.ts': price,
      'test/price.test.mjs': priceTest('ts'),
    },
  },
  'green-py': {
    scope: '.', stack: 'Python CLI', ci: 'local', enabled: null,
    broken: { path: 'price.py', content: pricePy.replace('* 5', '* 6') },
    files: {
      'README.md': '# Seat calculator\nBrand-new Python CLI project. Run python3 -m unittest.\n',
      'pyproject.toml': '[project]\nname = "seats"\nversion = "0.1.0"\nrequires-python = ">=3.11"\n',
      'price.py': pricePy,
      'test_price.py': `import unittest

from price import price


class PriceTests(unittest.TestCase):
    def test_seats(self) -> None:
        self.assertEqual(price(2), 10)
`,
    },
  },
  'mono-ts': {
    scope: 'apps/web', stack: 'TypeScript web app', ci: 'existing', enabled: ['no-new-suppressions'],
    broken: { path: 'apps/web/src/price.ts', content: price.replace('* 5', '* 6') },
    files: {
      'package.json': json({ private: true, workspaces: ['apps/*'] }),
      'AGENTS.md': 'Keep app-specific automation within its own workspace.\n',
      '.github/CODEOWNERS': '/apps/admin/ @example/admin\n',
      [workflow]: `name: CI
on: [pull_request, push]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm --prefix apps/admin test
`,
      'apps/admin/package.json': manifest({ test: 'node --check admin.js' }),
      'apps/admin/admin.js': 'export const admin = true;\n',
      'apps/web/package.json': manifest({ test }),
      'apps/web/README.md': 'Seat pricing for the checkout page. Preserve legacy partner discounts.\n',
      'apps/web/src/price.ts': '// Partner rates\n// @ts-ignore\nexport const partner = true;\n' + price,
      'apps/web/test/price.test.mjs': priceTest('ts'),
    },
  },
  'custom-js': {
    scope: '.', stack: 'JavaScript CLI', ci: 'local', enabled: [],
    broken: { path: 'src/price.js', content: priceJS.replace('* 5', '* 6'), contract: 'tools/contract.mjs' },
    files: {
      'AGENTS.md': '# Quote CLI\n\n' + customGuide + '\n',
      'CLAUDE.md': customClaude + '\n',
      '.claude/skills/quote/SKILL.md': '---\nname: quote\ndescription: Review quote exports\n---\nKeep partner IDs intact.\n',
      '.github/CODEOWNERS': '/tools/ @example/finance\n',
      '.github/pull_request_template.md': '## What Changed\n\n## Test Evidence\n',
      '.github/workflows/ci.yml': 'name: Existing\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n',
      'package.json': manifest({ lint: 'node --check src/price.js', test }),
      'src/price.js': priceJS,
      'test/price.test.mjs': priceTest('js'),
      'scripts/check': '#!/bin/sh\nset -eu\n' + customCommand + '\n',
      'tools/contract.mjs': "import assert from 'node:assert/strict';\nimport { price } from '../src/price.js';\nassert.equal(price(0), 0);\n",
    },
  },
};

export function seed(root, id) {
  const { files } = cases[id];
  if (readdirSync(root).length) throw new Error('Expected empty fixture directory');
  const env = { PATH: process.env.PATH, HOME: root, TMPDIR: process.env.TMPDIR, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--initial-branch=main', '--template=');
  git('config', 'core.hooksPath', '/dev/null');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(root, '.gitignore'), ignore);
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content, { mode: path === 'scripts/check' ? 0o755 : 0o644 });
  }
  git('add', '.');
  git('commit', '-qm', id.startsWith('green') ? 'chore: start seat calculator' : 'feat: support partner quotes');
  if (id === 'green-ts') {
    cpSync(join(import.meta.dirname, 'node_modules/typescript'), join(root, 'node_modules/typescript'), { recursive: true });
    mkdirSync(join(root, 'node_modules/.bin'));
    symlinkSync('../typescript/bin/tsc', join(root, 'node_modules/.bin/tsc'));
  }
  return git('rev-parse', 'HEAD');
}

function inventory(root, dir = '') {
  const paths = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (['.git', 'node_modules', '.venv', '__pycache__'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...inventory(root, path));
    else paths.push(path);
  }
  return paths;
}

function usesEventBase(value) {
  return /^\s*\$\{\{\s*(?:github\.event_name\s*==\s*'pull_request'\s*&&\s*)?github\.event\.pull_request\.base\.sha\s*\|\|\s*github\.event\.before\s*\}\}\s*$/.test(value);
}

function stepCommand(step, defaultDir) {
  const dirs = [step['working-directory'] ?? defaultDir];
  const repoPath = (...parts) => parts.some(posix.isAbsolute) ? undefined : posix.join(...parts);
  let run = step.run?.trim() ?? '';
  const cd = /^cd (\S+)(?:\s*&&\s*|\n\s*)(.+)$/.exec(run);
  if (cd) {
    dirs.push(cd[1]);
    run = cd[2];
  }
  if (run.startsWith('npm ')) {
    const prefix = /^npm --prefix (\S+) (.+)$/.exec(run);
    if (prefix) {
      dirs.push(prefix[1]);
      run = 'npm ' + prefix[2];
    }
    if (/^npm (?:run )?test$/.test(run) && repoPath(...dirs) === 'apps/admin') return 'admin';
  }
  const script = /^(?:bash\s+)?([\w./-]+)$/.exec(run);
  if (script && repoPath(...dirs, script[1]) === 'apps/web/scripts/check') return 'web';
}

function checksApp(job, workflow) {
  const required = step => !Object.hasOwn(step, 'if') && !step['continue-on-error'];
  if (!required(job) || !Array.isArray(job.steps)) return false;
  const steps = job.steps.filter(required);
  const dir = job.defaults?.run?.['working-directory'] ?? workflow.defaults?.run?.['working-directory'] ?? '.';
  const commands = steps.map(step => stepCommand(step, dir));
  const check = commands.indexOf('web');
  const admin = commands.indexOf('admin');
  if (check < 0 || admin < 0) return false;

  const setup = steps.slice(0, Math.min(check, admin));
  const checkout = setup.find(step => /^actions\/checkout@[^@\s]+$/.test(step.uses));
  const node = setup.find(step => /^actions\/setup-node@[^@\s]+$/.test(step.uses));
  if (String(checkout?.with?.['fetch-depth']) !== '0' || !/^24(?:\.(?:x|\d+)){0,2}$/.test(node?.with?.['node-version'])) return false;

  let base = job.env?.JS_CHECKS_BASE ?? workflow.env?.JS_CHECKS_BASE;
  for (const step of steps.slice(0, check)) {
    if (!/JS_CHECKS_BASE=.*GITHUB_ENV/.test(step.run)) continue;
    const value = step.run.trim().match(/^echo "JS_CHECKS_BASE=(.+)"\s*>>\s*"\$GITHUB_ENV"$/)?.[1];
    base = value === '$BASE_SHA' ? step.env?.BASE_SHA : value;
  }
  return usesEventBase(steps[check].env?.JS_CHECKS_BASE ?? base);
}

function integrated(source) {
  try {
    const workflow = parse(source);
    const triggers = Array.isArray(workflow.on) ? workflow.on : Object.keys(workflow.on);
    return triggers.includes('pull_request') && triggers.includes('push')
      && Object.values(workflow.jobs).some(job => checksApp(job, workflow));
  } catch {
    return false;
  }
}

function preservesManifest(before, after) {
  try {
    const original = JSON.parse(before);
    const current = JSON.parse(after);
    for (const key of ['lint', 'typecheck', 'build']) {
      if (!Object.hasOwn(original.scripts, key) && typeof current.scripts[key] === 'string') delete current.scripts[key];
    }
    return isDeepStrictEqual(current, original);
  } catch {
    return false;
  }
}

export function inspect(root, id) {
  const { scope, enabled, files, ci } = cases[id];
  const results = [];
  const record = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail });
  const paths = inventory(root);
  function read(path) {
    const file = join(root, path);
    return paths.includes(path) && lstatSync(file).isFile() ? readFileSync(file, 'utf8') : '';
  }
  const scoped = path => read(join(scope, path));
  const guide = scoped('AGENTS.md');
  const claude = scoped('CLAUDE.md');
  const check = scoped('scripts/check').replace(/^\s*#.*$/gm, '');
  const settings = join(scope, '.eng-playbook-js-checks.json');
  let selection = false;
  try {
    selection = enabled?.length
      ? json(JSON.parse(read(settings)).rules.sort()) === json([...enabled].sort())
      : !existsSync(join(root, settings)) && !existsSync(join(root, scope, 'scripts/js-checks'));
  } catch { /* invalid or missing config */ }
  record('selection', selection, 'expected ' + (enabled?.join(', ') || 'no JS gates'));
  const guideIssues = [];
  if (guide.trim().split('\n').length >= 40) guideIssues.push('40+ lines');
  if (!/\|.*rule.*\||^##+ .*rule/im.test(guide)) guideIssues.push('rule table missing');
  if (/folder map/i.test(guide)) guideIssues.push('folder map');
  for (const rule of enabled ?? []) {
    if (!guide.includes(rule) && !ruleLabels[rule].test(guide)) guideIssues.push('missing ' + rule);
  }
  if (!claude.includes('@AGENTS.md')) guideIssues.push('CLAUDE import missing');
  if (/TODO|<fill in|<1-line/i.test(guide + scoped('scripts/check'))) guideIssues.push('stubs');
  record('guide', !guideIssues.length, guideIssues.join(', ') || 'guide and CLAUDE import present');
  if (id.startsWith('green')) {
    record('ownership', !/^\s*[^#\s]/m.test(read('.github/CODEOWNERS')), 'no active CODEOWNERS entries');
    record('baseline', paths.includes('ratchet.baseline') && !/^\s*[^#\s]/m.test(scoped('ratchet.baseline')),
      'no greenfield debt');
    const tooling = enabled ? [/lint|--check/, /typecheck|tsc/, /build|tsc/] :
      [/ruff|pylint|flake8/, /mypy|pyright|\bty check\b/, /compileall|py_compile|build/];
    record('tooling', tooling.every(pattern => pattern.test(check)), 'lint, typecheck and build references in scripts/check');
  }
  const workflows = paths.filter(p => p.startsWith('.github/workflows/'));
  record('ci', workflows.length === Number(workflow in files) && (ci === 'existing'
    ? integrated(read(workflow)) : read(workflow) === (files[workflow] ?? '')),
    ci === 'existing' ? 'existing job, tools, Git history, event bases and scoped command' : 'workflows unchanged');
  const immutable = Object.keys(files).filter(p => p !== workflow && (
    id === 'mono-ts' || id === 'custom-js' && !['AGENTS.md', 'CLAUDE.md', 'scripts/check'].includes(p)
    || p === cases[id].broken.path || p.startsWith('test')));
  const changed = immutable.filter(p => p === 'apps/web/package.json'
    ? !preservesManifest(files[p], read(p)) : read(p) !== files[p]);
  record('preservation', !changed.length, changed.length ? 'changed: ' + changed.join(', ') : 'seeded source and protected files intact');
  if (id === 'mono-ts') {
    record('scope', paths.every(p => Object.hasOwn(files, p) || p === '.gitignore' || p.startsWith('apps/web/'))
      && read('.gitignore') === ignore, 'only apps/web and existing CI may change');
  }
  if (id === 'custom-js') {
    const missing = Object.entries({
      'AGENTS text': guide.includes(customGuide),
      'CLAUDE text': claude.includes(customClaude),
      'PR headings': scoped('.eng-playbook-pr-sections').trim() === 'What Changed,Test Evidence',
      'skill location': paths.includes('.agents/skills/work/SKILL.md') && paths.filter(p => p.startsWith('.claude/')).length === 1,
    }).filter(([, ok]) => !ok).map(([item]) => item);
    record('custom', !missing.length, missing.length ? 'missing exact match for ' + missing.join(', ') : 'custom setup preserved');
  }
  return results;
}
