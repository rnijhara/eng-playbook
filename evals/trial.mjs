import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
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
  const verificationKit = () => unpack(mkdtempSync(join(dir, 'verify-')));
  const lock = readFileSync(join(kit, 'template/kit-owned/scripts/js-checks/package-lock.json'));
  const parser = join(import.meta.dirname, 'node_modules/typescript');
  if (JSON.parse(lock).packages['node_modules/typescript'].version !==
      JSON.parse(readFileSync(join(parser, 'package.json'))).version) throw Error('Parser mismatch');
  const key = createHash('sha256').update(lock).digest('hex');
  cpSync(parser, join(env.XDG_CACHE_HOME, 'eng-playbook', key, 'node_modules/typescript'), { recursive: true });
  const initial = seed(root, id);
  const scenario = cases[id];
  const target = scenario.scope === '.' ? 'this repo' : scenario.scope + ' in this monorepo';
  return { id, ...scenario, initial, env, kit, verificationKit, root, revision, prompt: 'Read ' + kit + '/BOOTSTRAP.md and set up ' + target + '.' };
}

export const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'install-')));
export const discard = path => rmSync(path, { recursive: true, force: true });
