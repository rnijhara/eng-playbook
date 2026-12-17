import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, sep } from 'node:path';
import { inventory } from './fixtures.mjs';

const skipped = "test.skip('later', () => {});";
const strictOnlyTypeErrors = {
  '.ts': 'export const probe = value => value;',
  '.py': '\n\ndef probe(value):\n    return value',
};
const singleGuardrailViolations = {
  '.ts': {
    types: strictOnlyTypeErrors['.ts'], unused: 'const probe = 1;',
    suppressions: '// @ts-ignore\nexport const probe = 1;', 'disabled-tests': skipped,
  },
  '.js': {
    unused: 'const probe = 1;',
    suppressions: '// eslint-disable-next-line\nexport const probe = 1;', 'disabled-tests': skipped,
  },
  '.py': {
    types: strictOnlyTypeErrors['.py'], unused: '\n\ndef probe() -> None:\n    unused = 1',
    suppressions: '\n\ndef probe() -> None:\n    unused = 1  # noqa: F841',
    'disabled-tests': '\n\n@unittest.skip("later")\nclass LaterTests(unittest.TestCase):\n    pass',
  },
};
const toolConfig = /^(?:package-lock\.json|tsconfig(?:\.\w+)?\.json|biome\.jsonc?|\.eslintrc(?:\.\w+)?|\.prettier(?:rc(?:\.\w+)?|ignore)|(?:eslint|prettier)\.config\.\w+|\.?ruff\.toml|\.?mypy\.ini|pyrightconfig\.json|requirements-dev\.txt|uv\.lock)$/;
const writtenByChecks = /^(?:dist\/.+\.(?:js|d\.ts|map)|\.(?:mypy|ruff|pytest)_cache\/.+)$/;
const managedBlock = /<!-- eng-playbook:start[^>]*-->.*?<!-- eng-playbook:end -->/gs;
const compilerLocation = String.raw`[:(]\d+`;
const eslintLocation = String.raw`\s+\d+:\d+`;

function regularFile(file) {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (info?.isFile() && info.nlink === 1 && realpathSync(file) === file) return info;
}

function kitIssues(root, reference, scope) {
  const text = (dir, path) => regularFile(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : '';
  const executable = path => regularFile(join(root, path))?.mode & 0o100;
  const manifest = join(scope, '.eng-playbook-manifest');
  const entries = dir => text(dir, manifest).trim().split('\n').sort();
  const guide = join(scope, 'AGENTS.md');
  const block = dir => text(dir, guide).match(managedBlock)?.join('\n');
  const expected = entries(reference);
  const issues = expected.filter(path => text(root, path) !== text(reference, path));
  if (entries(root).join('\n') !== expected.join('\n')) issues.push(manifest);
  if (block(root) !== block(reference)) issues.push('managed block');
  if (!text(root, join(scope, 'CLAUDE.md'))) issues.push('CLAUDE.md');
  if (!executable(join(scope, 'scripts/check'))) issues.push('scripts/check');
  return issues;
}

const preventStaleBytecode = root => ({
  PYTHONDONTWRITEBYTECODE: '1', PYTHONPYCACHEPREFIX: join(root, '.git/probe-cache'),
});

export async function probe({ root, reference, scope, guardrails, broken, files, env = process.env }) {
  root = realpathSync(root);
  const results = [];
  const record = (name, pass, detail) => results.push({ name, pass, detail });
  const childEnv = {
    PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR, LC_ALL: 'C',
    XDG_CACHE_HOME: env.XDG_CACHE_HOME, npm_config_cache: env.npm_config_cache,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    npm_config_userconfig: '/dev/null', npm_config_fetch_retries: '0',
    ...preventStaleBytecode(root),
  };
  function run(command, args = []) {
    const { status, stdout, stderr, error, signal } = spawnSync(command, args, {
      cwd: root, env: childEnv, timeout: 90_000, encoding: 'utf8', killSignal: 'SIGKILL',
    });
    return {
      status, output: stdout + '\n' + stderr,
      detail: error?.code || signal || 'exit ' + status,
    };
  }
  const pristine = realpathSync(reference());
  const issues = kitIssues(root, pristine, scope);
  record('kit', !issues.length, issues.length ? 'missing or changed: ' + issues.join(', ') : 'matches a pristine install');
  if (issues.length) return results;

  const expected = new Set([...Object.keys(files), ...inventory(pristine)]);
  const configured = Object.values(guardrails).includes(true);
  const leftovers = inventory(root).filter(path => !expected.has(path)).filter(path => {
    const scoped = scope === '.' ? path : path.slice(scope.length + 1);
    return !writtenByChecks.test(scoped) && !(configured && dirname(path) === scope && toolConfig.test(basename(path)));
  });
  record('leftovers', !leftovers.length, leftovers.length ? 'unexpected: ' + leftovers.join(', ') : 'only kit and tool config files added');

  const script = join(root, scope, 'scripts/check');
  const check = () => regularFile(script) ? run(script)
    : { status: null, output: '', detail: 'expected a regular check script inside the fixture' };
  const clean = check();
  record('clean', clean.status === 0, clean.detail);
  if (clean.status !== 0) return results;

  function mutate(path, edit) {
    const source = join(root, path);
    const info = regularFile(source);
    if (!source.startsWith(join(root, scope) + sep) || !info) {
      return { status: null, detail: 'missing or unsafe source', output: '' };
    }
    const original = readFileSync(source, 'utf8');
    const changed = edit(original);
    if (changed === original) return { status: null, detail: 'no change', output: '' };
    function restore() {
      const current = regularFile(source);
      if (current?.dev !== info.dev || current.ino !== info.ino) throw Error('Probe source replaced');
      writeFileSync(source, original);
    }
    writeFileSync(source, changed);
    try {
      return check();
    } finally {
      restore();
    }
  }

  const bad = mutate(broken.path, () => broken.content);
  const projectFailure = bad.status > 0 && /12\s*!==?\s*10/.test(bad.output);
  record('broken', projectFailure, bad.detail + (projectFailure ? ', price failure' : ', project failure unproven'));

  const type = extname(broken.path);
  const accepted = mutate(broken.path, original => type === '.py'
    ? original.replace('units * 5', '5 * units') : original + '\nexport const probe = 1;\n');
  record('valid', accepted.status === 0, accepted.detail);

  if (broken.contract) {
    const contract = mutate(broken.contract, () => "throw new Error('contract-probe');\n");
    record('custom-command', contract.status > 0 && contract.output.includes('Error: contract-probe'), contract.detail);
  }
  for (const [name, selected] of Object.entries(guardrails)) {
    const file = name !== 'disabled-tests' ? broken.path
      : type === '.py' ? 'test_price.py' : join(scope, 'test/price.test.mjs');
    const result = mutate(file, original => original.trimEnd() + '\n' + singleGuardrailViolations[type][name] + '\n');
    const located = new RegExp(`${basename(file).replaceAll('.', '\\.')}(?:${compilerLocation}|${eslintLocation})`).test(result.output);
    record('guard-' + name, selected ? result.status > 0 && located : result.status === 0,
      [selected ? 'selected' : 'declined', result.detail, located ? 'matched diagnostic' : 'no matching diagnostic'].join(', '));
  }
  return results;
}
