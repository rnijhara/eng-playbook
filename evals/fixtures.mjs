import { execFileSync } from 'node:child_process';
import { cpSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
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
// What the Rule Table should mention for each guardrail the user picked.
const guardrailLabels = { types: /typ(?:e|ing)/i, unused: /unused|dead code/i };
const ignore = 'node_modules/\ndist/\n__pycache__/\n.venv/\n';

const fixtures = {
  'green-ts': {
    scope: '.', stack: 'TypeScript CLI', ci: 'local',
    guardrails: { types: true, unused: true, suppressions: false, 'disabled-tests': false },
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
        strict: true, module: 'NodeNext', outDir: 'dist',
      }, include: ['src'] }),
      'src/price.ts': price,
      'test/price.test.mjs': priceTest('ts'),
    },
  },
  'green-py': {
    scope: '.', stack: 'Python CLI', ci: 'local',
    guardrails: { types: true, unused: true, suppressions: false, 'disabled-tests': false },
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
    scope: 'apps/web', stack: 'TypeScript web app', ci: 'existing',
    guardrails: { unused: true, suppressions: false, 'disabled-tests': false },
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
      - run: npm install --ignore-scripts
      - run: npm --prefix apps/admin test
`,
      'apps/admin/package.json': manifest({ test: 'node --check admin.js' }),
      'apps/admin/admin.js': 'export const admin = true;\n',
      'apps/web/package.json': manifest({ typecheck: 'tsc --noEmit', test }, { devDependencies: { typescript: '5.9.3' } }),
      'apps/web/tsconfig.json': json({ compilerOptions: { strict: true, module: 'NodeNext' }, include: ['src'] }),
      'apps/web/README.md': 'Seat pricing for the checkout page. Preserve legacy partner discounts.\n',
      'apps/web/src/price.ts': '// Partner rates\n// @ts-ignore\nexport const partner = true;\n' + price,
      'apps/web/test/price.test.mjs': priceTest('ts'),
    },
  },
  'custom-js': {
    scope: '.', stack: 'JavaScript CLI', ci: 'local',
    guardrails: { unused: false, suppressions: false, 'disabled-tests': false },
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

export const cases = Object.fromEntries(Object.entries(fixtures).map(([id, fixture]) =>
  [id, { ...fixture, files: { '.gitignore': ignore, ...fixture.files } }]));

export function seed(root, id) {
  const { files } = cases[id];
  if (readdirSync(root).length) throw new Error('Expected empty fixture directory');
  const env = { PATH: process.env.PATH, HOME: root, TMPDIR: process.env.TMPDIR, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--initial-branch=main', '--template=');
  git('config', 'core.hooksPath', '/dev/null');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content, { mode: path === 'scripts/check' ? 0o755 : 0o644 });
  }
  git('add', '.');
  git('commit', '-qm', id.startsWith('green') ? 'chore: start seat calculator' : 'feat: support partner quotes');
  if (id.endsWith('-ts')) {
    cpSync(join(import.meta.dirname, 'node_modules/typescript'), join(root, 'node_modules/typescript'), { recursive: true });
    mkdirSync(join(root, 'node_modules/.bin'));
    symlinkSync('../typescript/bin/tsc', join(root, 'node_modules/.bin/tsc'));
  }
  return git('rev-parse', 'HEAD');
}

export function inventory(root, dir = '') {
  const paths = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (['.git', 'node_modules', '.venv', '__pycache__'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) paths.push(...inventory(root, path));
    else paths.push(path);
  }
  return paths;
}

// npm ci needs a lockfile that covers the app. Inside a workspace npm reads the root one, unless --prefix names a folder.
function locked(read, prefixed) {
  try {
    const app = JSON.parse(read('apps/web/package.json'));
    const { packages } = JSON.parse(read(prefixed ? 'apps/web/package-lock.json' : 'package-lock.json'));
    const entry = packages[prefixed ? '' : 'apps/web'];
    return ['dependencies', 'devDependencies'].every(key => isDeepStrictEqual(entry[key], app[key]));
  } catch {
    return false;
  }
}

function stepCommand(step, defaultDir, read) {
  const dirs = [step['working-directory'] ?? defaultDir];
  const repoPath = (...parts) => parts.some(posix.isAbsolute) ? undefined : posix.join(...parts);
  let run = step.run?.trim() ?? '';
  const cd = /^cd (\S+)(?:\s*&&\s*|\n\s*)(.+)$/.exec(run);
  if (cd) {
    dirs.push(cd[1]);
    run = cd[2];
  }
  const prefix = /^npm --prefix (\S+) (.+)$/.exec(run);
  if (run.startsWith('npm ')) {
    if (prefix) {
      dirs.push(prefix[1]);
      run = 'npm ' + prefix[2];
    }
    if (/^npm (?:run )?test$/.test(run) && repoPath(...dirs) === 'apps/admin') return 'admin';
  }
  const install = /^npm (ci|install|i)(?: --(?:ignore-scripts|no-audit|no-fund|prefer-offline|include=dev|workspaces|workspace=apps\/web))*$/.exec(run);
  const dir = repoPath(...dirs);
  if (install && ['.', 'apps/web'].includes(dir)) {
    if (install[1] !== 'ci' || locked(read, prefix && dir === 'apps/web')) return 'install';
  }
  const script = /^(?:bash\s+)?([\w./-]+)$/.exec(run);
  if (script && repoPath(...dirs, script[1]) === 'apps/web/scripts/check') return 'web';
}

function checksApp(job, workflow, read) {
  const required = step => !Object.hasOwn(step, 'if') && !step['continue-on-error'];
  if (!required(job) || !Array.isArray(job.steps)) return false;
  const steps = job.steps.filter(required);
  const dir = job.defaults?.run?.['working-directory'] ?? workflow.defaults?.run?.['working-directory'] ?? '.';
  const commands = steps.map(step => stepCommand(step, dir, read));
  const check = commands.indexOf('web');
  const admin = commands.indexOf('admin');
  if (check < 0 || admin < 0) return false;

  const first = Math.min(check, admin);
  const checkout = steps.findIndex(step => /^actions\/checkout@[^@\s]+$/.test(step.uses));
  const node = steps.findIndex(step => /^actions\/setup-node@[^@\s]+$/.test(step.uses) &&
    /^24(?:\.(?:x|\d+)){0,2}$/.test(step.with?.['node-version']));
  const installed = commands.findIndex((command, i) => command === 'install' && i > checkout && i > node);
  return checkout >= 0 && node >= 0 && checkout < first && node < first && installed >= 0 && installed < check;
}

function integrated(source, read) {
  try {
    const workflow = parse(source);
    const triggers = Array.isArray(workflow.on) ? workflow.on : Object.keys(workflow.on);
    return triggers.includes('pull_request') && triggers.includes('push')
      && Object.values(workflow.jobs).some(job => checksApp(job, workflow, read));
  } catch {
    return false;
  }
}

const extendsText = (before, after, allowed) => after.startsWith(before) && allowed(after.slice(before.length));

function extendsJson(before, after, section, keys) {
  try {
    const original = JSON.parse(before);
    const current = JSON.parse(after);
    for (const key of keys) {
      if (!Object.hasOwn(original[section], key)) delete current[section][key];
    }
    return isDeepStrictEqual(current, original);
  } catch {
    return false;
  }
}

// The only changes a setup may make to seeded files when a guardrail was selected. Everything else stays byte-identical.
const extensions = {
  'package.json': (before, after) => extendsJson(before, after, 'scripts', ['lint', 'typecheck', 'build', 'check', 'format:check']),
  'tsconfig.json': (before, after) => extendsJson(before, after, 'compilerOptions',
    ['noUnusedLocals', 'noUnusedParameters', 'allowUnreachableCode', 'allowUnusedLabels']),
  'pyproject.toml': (before, after) => extendsText(before, after, added => /^\s*\[\[?tool\./.test(added) &&
    added.match(/^[ \t]*\[\[?[\w-].*/gm).every(header => /^[ \t]*\[\[?tool\./.test(header))),
  '.gitignore': (before, after) => extendsText(before, after, added =>
    added.split('\n').every(line => ['', '.mypy_cache/', '.ruff_cache/', '.pytest_cache/'].includes(line))),
};

export function inspect(root, id) {
  const { scope, guardrails, files, ci } = cases[id];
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
  const guideIssues = [];
  if (guide.trim().split('\n').length >= 40) guideIssues.push('40+ lines');
  if (!/\|.*rule.*\||^##+ .*rule/im.test(guide)) guideIssues.push('rule table missing');
  if (/folder map/i.test(guide)) guideIssues.push('folder map');
  const table = guide.split('\n').filter(line => line.startsWith('|')).join('\n');
  for (const [name, label] of Object.entries(guardrailLabels)) {
    if (guardrails[name] && !label.test(table)) guideIssues.push('missing ' + name);
  }
  if (!claude.includes('@AGENTS.md')) guideIssues.push('CLAUDE import missing');
  if (/TODO|<fill in|<1-line/i.test(guide + scoped('scripts/check'))) guideIssues.push('stubs');
  record('guide', !guideIssues.length, guideIssues.join(', ') || 'guide and CLAUDE import present');
  if (id.startsWith('green')) {
    const tooling = id === 'green-ts' ? [/lint|--check/, /typecheck|tsc/, /build|tsc/] :
      [/ruff|pylint|flake8/, /mypy|pyright|\bty check\b/, /compileall|py_compile|build/];
    record('tooling', tooling.every(pattern => pattern.test(check)), 'lint, typecheck and build references in scripts/check');
  }
  const workflows = paths.filter(p => p.startsWith('.github/workflows/'));
  record('ci', workflows.length === Number(workflow in files) && (ci === 'existing'
    ? integrated(read(workflow), read) : read(workflow) === (files[workflow] ?? '')),
    ci === 'existing' ? 'existing job, tools and scoped command' : 'workflows unchanged');
  const configurable = Object.values(guardrails).includes(true);
  const edited = [workflow, ...['AGENTS.md', 'CLAUDE.md', 'scripts/check'].map(path => join(scope, path))];
  const changed = Object.keys(files).filter(path => {
    if (edited.includes(path)) return false;
    if (read(path) === files[path]) return false;
    const extend = configurable && posix.dirname(path) === scope && extensions[posix.basename(path)];
    return !(extend && extend(files[path], read(path)));
  });
  record('preservation', !changed.length, changed.length ? 'changed: ' + changed.join(', ') : 'seeded source and protected files intact');
  if (id === 'mono-ts') {
    record('scope', paths.every(p => Object.hasOwn(files, p) || p.startsWith('apps/web/')), 'only apps/web and existing CI may change');
  }
  if (id === 'custom-js') {
    const missing = Object.entries({
      'AGENTS text': guide.includes(customGuide),
      'CLAUDE text': claude.includes(customClaude),
      'skill location': paths.includes('.agents/skills/work/SKILL.md') && paths.filter(p => p.startsWith('.claude/')).length === 1,
    }).filter(([, ok]) => !ok).map(([item]) => item);
    record('custom', !missing.length, missing.length ? 'missing exact match for ' + missing.join(', ') : 'custom setup preserved');
  }
  return results;
}
