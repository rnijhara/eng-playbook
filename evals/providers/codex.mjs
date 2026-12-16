import { existsSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { scratch, discard } from '../trial.mjs';

export async function open({ root, env, prompt }, { model, chat }) {
  const { loadApiProvider } = await import('promptfoo');
  const home = scratch();
  try {
    if (!process.env.OPENAI_API_KEY && !process.env.CODEX_API_KEY) {
      const login = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'auth.json');
      if (!existsSync(login)) throw Error('Missing login');
      symlinkSync(login, join(home, 'auth.json'));
    }
    const config = {
      ...(chat ? { developer_instructions: chat } : {}),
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
        const events = [];
        for (const item of trace.items) {
          if (item.type === 'agentMessage') events.push({ type: 'message', text: item.text });
          if (item.type === 'fileChange') events.push({ type: 'edit' });
          if (item.type === 'commandExecution') events.push({
            type: 'command', command: item.command, ok: item.exitCode === 0, output: item.aggregatedOutput,
          });
        }
        for (const request of trace.serverRequests) {
          if (request.method?.includes('requestUserInput')) events.push({ type: 'question' });
        }
        return { session: trace.threadId, text: response.output, events };
      },
      async close() { try { await provider.cleanup(); } finally { discard(home); } },
    };
  } catch (error) {
    discard(home);
    throw error;
  }
}
