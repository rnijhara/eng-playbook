import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cases, seed } from './fixtures.mjs';

export function kitRevision() {
  return execFileSync('git', ['rev-parse', '--verify', '--end-of-options', (process.env.EVAL_REF || 'HEAD') + '^{commit}'],
    { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
}

export function prepare(id, dir, revision = kitRevision()) {
  function folder(name) {
    const path = join(dir, name);
    mkdirSync(path);
    return path;
  }
  const root = folder('project');
  const kit = folder('eng-playbook');
  const env = {
    HOME: folder('home'), TMPDIR: folder('tmp'), XDG_CACHE_HOME: folder('cache'),
    PATH: process.env.PATH, LC_ALL: 'C', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    npm_config_cache: join(dir, 'cache/npm'), npm_config_fetch_retries: '0',
  };
  const git = (...args) => execFileSync('git', args, { cwd: join(import.meta.dirname, '..'), env });
  const archive = git('archive', revision, '--', ':/BOOTSTRAP.md', ':/VERSION', ':/scripts', ':/template');
  function unpack(destination) {
    execFileSync('tar', ['-xf', '-', '-C', destination], { input: archive });
    return destination;
  }
  unpack(kit);
  const initial = seed(root, id);
  const scenario = cases[id];
  // A pristine install to compare against, independent of the kit copy the agent can edit.
  function reference() {
    const source = unpack(mkdtempSync(join(dir, 'pristine-')));
    const installed = mkdtempSync(join(dir, 'reference-'));
    mkdirSync(join(installed, scenario.scope), { recursive: true });
    const flags = scenario.scope === '.' ? [] : ['--subdir', scenario.scope];
    execFileSync(join(source, 'scripts/init-repo.sh'), [...flags, installed], { env, stdio: 'pipe' });
    return installed;
  }
  const target = scenario.scope === '.' ? 'this repo' : scenario.scope + ' in this monorepo';
  return { id, ...scenario, initial, env, kit, reference, root, revision, prompt: 'Read ' + kit + '/BOOTSTRAP.md and set up ' + target + '.' };
}

export const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'install-')));
export const discard = path => rmSync(path, { recursive: true, force: true });
