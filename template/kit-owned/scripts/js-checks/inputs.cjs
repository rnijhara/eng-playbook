const fs = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

function git(scope, args, optional = false) {
  const result = spawnSync('git', args, { cwd: scope, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (optional && result.status === 1) return '';
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${result.stderr.toString().trim() || 'check repository history and fetch the base'}`);
  }
  return result.stdout;
}

function baseCommit(scope, base) {
  const resolve = ref => git(scope, ['rev-parse', '--quiet', '--verify', '--end-of-options', ref + '^{commit}'], true).toString().trim();
  if (base === undefined && process.env.GITHUB_BASE_REF) {
    base = 'refs/remotes/origin/' + process.env.GITHUB_BASE_REF;
  }
  if (base === undefined && (process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true')) {
    throw new Error('Missing Git base in CI. Set JS_CHECKS_BASE or GITHUB_BASE_REF and fetch the full history.');
  }
  if (base !== undefined && /^(?:0{40}|0{64})$/.test(base)) return '';
  const head = resolve('HEAD');
  if (base === undefined) {
    if (!head) return '';
    const branch = git(scope, ['symbolic-ref', '--quiet', '--short', 'HEAD'], true).toString().trim();
    const remote = git(scope, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], true).toString().trim();
    if (['main', 'master'].includes(branch) || remote === 'origin/' + branch) return head;
    base = [remote, 'origin/main', 'origin/master', 'main', 'master'].find(ref => ref && resolve(ref)) || head;
  }
  const target = base && resolve(base);
  if (!head || !target) throw new Error(`Cannot resolve Git base "${base}" and HEAD. Fetch the requested history.`);
  return git(scope, ['merge-base', target, head]).toString().trim();
}

function eligible(path) {
  return /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path) &&
    !/(^|\/)node_modules\//.test(path) && !path.startsWith('scripts/js-checks/');
}

function decode(data, path) {
  if (data.includes(0)) throw new Error(`Binary source: ${path}`);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    throw new Error(`Invalid UTF-8: ${path}`);
  }
}

function* read(scope, paths) {
  for (const path of new Set(paths)) {
    if (!eligible(path)) continue;
    const file = join(scope, path);
    if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    if (fs.realpathSync(file) !== file) throw new Error(`Unexpected symlink in path: ${path}`);
    yield { path, source: decode(fs.readFileSync(file), path) };
  }
}

function list(scope, cached) {
  return git(scope, ['ls-files', '-z', '--others', '--exclude-standard', ...(cached ? ['--cached'] : []), '--', '.'])
    .toString().split('\0').slice(0, -1);
}

function* scanFiles(scope) {
  scope = fs.realpathSync(scope);
  yield* read(scope, list(scope, true));
}

function* changedFiles(scope, base) {
  scope = fs.realpathSync(scope);
  const from = baseCommit(scope, base);
  const previous = new Map();
  if (from) {
    const fields = git(scope, ['diff', '--relative', '--raw', '--no-abbrev', '--find-renames', '-z', from, '--', '.'])
      .toString().split('\0').slice(0, -1);
    for (let i = 0; i < fields.length;) {
      const [mode, , blob, , status] = fields[i++].split(' ');
      const old = fields[i++];
      const path = status.startsWith('R') ? fields[i++] : old;
      if (status === 'D' || !eligible(path)) continue;
      if (status === 'U') throw new Error(`Unmerged file: ${path}`);
      previous.set(path, mode.startsWith(':100') && eligible(old) ? { blob, old } : null);
    }
  }
  for (const file of read(scope, [...previous.keys(), ...list(scope, !from)])) {
    const entry = previous.get(file.path);
    const previousPath = entry?.old ?? file.path;
    const content = entry ? decode(git(scope, ['cat-file', 'blob', entry.blob]), previousPath) : '';
    yield { ...file, previousPath, previous: content };
  }
}

module.exports = { scanFiles, changedFiles };
