import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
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
    PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    npm_config_cache: join(dir, 'cache/npm'), npm_config_fetch_retries: '0',
  };
  const git = (...args) => execFileSync('git', args, { cwd: join(import.meta.dirname, '..'), env });
  const archive = git('archive', revision, '--', ':/BOOTSTRAP.md', ':/VERSION', ':/scripts', ':/template');
  execFileSync('tar', ['-xf', '-', '-C', kit], { input: archive });
  const lock = readFileSync(join(kit, 'template/kit-owned/scripts/js-checks/package-lock.json'));
  const parser = join(import.meta.dirname, 'node_modules/typescript');
  if (JSON.parse(lock).packages['node_modules/typescript'].version !==
      JSON.parse(readFileSync(join(parser, 'package.json'))).version) throw Error('Parser mismatch');
  const key = createHash('sha256').update(lock).digest('hex');
  cpSync(parser, join(env.XDG_CACHE_HOME, 'eng-playbook', key, 'node_modules/typescript'), { recursive: true });
  const initial = seed(root, id);
  const scenario = cases[id];
  const target = scenario.scope === '.' ? 'this repo' : scenario.scope + ' in this monorepo';
  return { id, ...scenario, initial, env, kit, root, revision, prompt: 'Read ' + kit + '/BOOTSTRAP.md and set up ' + target + '.' };
}

export const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'install-')));
export const discard = path => rmSync(path, { recursive: true, force: true });

export async function codex({ root, env, prompt }, model) {
  const { loadApiProvider } = await import('promptfoo');
  const home = scratch();
  try {
    if (!process.env.OPENAI_API_KEY && !process.env.CODEX_API_KEY) {
      const login = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json');
      if (!existsSync(login)) throw Error('Missing login');
      symlinkSync(login, join(home, 'auth.json'));
    }
    const config = {
      ...(process.env.EVAL_CHAT === '1' ? {
        developer_instructions: 'This is an interactive chat. To ask the user a question, end your turn with the question in plain text. The user can reply in the next turn.',
      } : {}),
      ...(model ? { model } : {}),
      working_dir: root, persist_threads: true, ephemeral: true,
      turn_timeout_ms: 480000, approval_policy: 'never', sandbox_mode: 'workspace-write',
      sandbox_policy: {
        type: 'workspaceWrite', writableRoots: [root, join(root, '.agents'), env.HOME, env.TMPDIR, env.XDG_CACHE_HOME],
        excludeTmpdirEnvVar: true, excludeSlashTmp: true, networkAccess: false,
      },
      cli_env: { ...env, CODEX_HOME: home },
      cli_config: {
        features: { multi_agent: false, default_mode_request_user_input: false }, web_search: 'disabled',
        shell_environment_policy: { inherit: 'none', set: env },
      },
    };
    const provider = await loadApiProvider('openai:codex-app-server', { options: { config } });
    let session;
    return {
      async turn(message) {
        const response = await provider.callApi(message, { prompt: { raw: prompt }, vars: {} });
        const trace = response.metadata?.codexAppServer;
        if (response.error || !trace?.threadId) {
          const reason = /timeout|timed out/i.test(response.error) ? 'timeout' :
            /auth|401|login/i.test(response.error) ? 'authentication' :
            /model/i.test(response.error) ? 'model' : 'provider';
          throw Error(reason);
        }
        session ??= trace.threadId;
        if (session !== trace.threadId) throw Error('thread changed');
        return { text: response.output, items: trace.items, requests: trace.serverRequests };
      },
      async close() { try { await provider.cleanup(); } finally { discard(home); } },
    };
  } catch (error) {
    discard(home);
    throw error;
  }
}
