import { spawnSync } from 'node:child_process';

export function jsonLines(command, args, cwd, env) {
  const { status, error, stdout } = spawnSync(command, args, {
    cwd, env, encoding: 'utf8', timeout: 480000, maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'], killSignal: 'SIGKILL',
  });
  if (error?.code === 'ENOENT') throw Error('Missing CLI');
  if (error?.code === 'ETIMEDOUT') throw Error('timeout');
  if (status !== 0 || !stdout.trim()) throw Error('provider');
  return stdout.trim().split('\n').map(line => JSON.parse(line));
}

export function toolEvents(name, input, output, ok) {
  switch (name.toLowerCase()) {
    case 'shell':
    case 'bash':
      return [{ type: 'command', command: input.command, output, ok }];
    case 'read':
      return ok ? [{ type: 'read', path: input.file_path ?? input.filePath }] : [];
    case 'edit':
    case 'write':
    case 'apply_patch':
      return ok ? [{ type: 'edit' }] : [];
    case 'question':
    case 'askuserquestion':
      return [{ type: 'question' }];
    default:
      return [];
  }
}
