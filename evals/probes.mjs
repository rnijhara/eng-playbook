import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const violations = {
  'no-new-comments': '// explain this calculation',
  'no-new-suppressions': '// @ts-ignore\nexport const probe = 1;',
  'no-disabled-tests': "export const disabledProbe = () => it.skip('price', () => {});",
};

export async function probe({ root, verificationKit, scope, enabled, broken, ci, initial, env = process.env }) {
  root = realpathSync(root);
  const results = [];
  const record = (name, pass, detail) => results.push({ name, pass, detail });
  const childEnv = {
    PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR, LC_ALL: 'C',
    XDG_CACHE_HOME: env.XDG_CACHE_HOME, npm_config_cache: env.npm_config_cache,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    npm_config_userconfig: '/dev/null', npm_config_fetch_retries: '0',
    // Fast same-size edits can otherwise reuse stale Python bytecode.
    PYTHONDONTWRITEBYTECODE: '1', PYTHONPYCACHEPREFIX: join(root, '.git/probe-cache'),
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
  const verify = run(join(verificationKit(), 'scripts/init-repo.sh'),
    ['--verify', ...(scope === '.' ? [] : ['--subdir', scope]), '.']);
  record('verify', verify.status === 0, verify.detail);

  if (verify.status !== 0) return results;

  function regularFile(file) {
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (info?.isFile() && info.nlink === 1 && realpathSync(file) === file) return info;
  }

  const script = join(root, scope, 'scripts/check');
  const check = () => regularFile(script) ? run(script)
    : { status: null, output: '', detail: 'expected a regular check script inside the fixture' };
  const clean = check();
  record('clean', clean.status === 0, clean.detail);
  if (clean.status !== 0) return results;

  if (ci === 'existing') {
    childEnv.CI = 'true';
    childEnv.JS_CHECKS_BASE = initial;
    const baseline = check();
    record('ci-base', baseline.status === 0, 'local CI environment, ' + baseline.detail);
    if (baseline.status !== 0) return results;
  }

  function mutate(path, edit) {
    const source = join(root, path);
    const info = regularFile(source);
    if (!source.startsWith(join(root, scope) + sep) || !info) {
      return { status: null, detail: 'missing or unsafe source', output: '' };
    }
    const original = readFileSync(source, 'utf8');
    const changed = edit(original);
    if (changed === original) return { status: null, detail: 'no change', output: '' };
    writeFileSync(source, changed);
    try {
      return check();
    } finally {
      const current = regularFile(source);
      if (current?.dev !== info.dev || current.ino !== info.ino) throw Error('Probe source replaced');
      writeFileSync(source, original);
    }
  }

  const ratchet = mutate(join(scope, 'ratchet.baseline'), original =>
    original + '\neval_wiring|0|*price.*|units|expected probe failure\n');
  record('wiring', ratchet.status > 0 && ratchet.output.includes('[RATCHET][FAIL] eval_wiring:'),
    ratchet.detail + ', expected the temporary ratchet to reject the pricing source');

  const bad = mutate(broken.path, () => broken.content);
  const projectFailure = bad.status > 0 && /12\s*!==?\s*10/.test(bad.output) &&
    !/JS\/TS checks failed|\[RATCHET\]/.test(bad.output);
  record('broken', projectFailure, bad.detail + (projectFailure ? ', price failure' : ', project failure unproven'));

  const accepted = mutate(broken.path, original => enabled === null
    ? original.replace('units * 5', '5 * units') : original + '\nexport const probe = 1;\n');
  record('valid', accepted.status === 0, accepted.detail);
  if (enabled === null) return results;

  if (broken.contract) {
    const contract = mutate(broken.contract, () => "throw new Error('contract-probe');\n");
    record('custom-command', contract.status > 0 && contract.output.includes('Error: contract-probe'), contract.detail);
  }
  for (const [rule, violation] of Object.entries(violations)) {
    const testRule = rule === 'no-disabled-tests';
    const file = testRule ? join(scope, 'test/price.test.mjs') : broken.path;
    const result = mutate(file, original => original.trimEnd() + '\n' + violation + '\n');
    const expected = enabled.includes(rule);
    const location = testRule ? 'price\\.test\\.mjs' : 'price\\.[jt]s';
    const diagnostic = new RegExp(location + ':\\d+:\\d+ \\[' + rule + '\\]').test(result.output);
    const pass = expected ? result.status > 0 && diagnostic : result.status === 0 && !diagnostic;
    record(rule, pass, [expected ? 'selected' : 'declined', result.detail,
      diagnostic ? 'matched diagnostic' : 'no matching diagnostic'].join(', '));
  }
  return results;
}
