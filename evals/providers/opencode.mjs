import { jsonLines, toolEvents } from '../cli.mjs';

export function parseTurn(records) {
  const events = [];
  const messages = [];
  const session = records[0]?.sessionID;
  let awaitingReply = false;
  for (const { type, part, sessionID } of records) {
    if (type === 'error' || sessionID !== session) throw Error('provider');
    if (type === 'text') {
      messages.push(part.text);
      awaitingReply = false;
    }
    if (type === 'tool_use' || (type === 'step_finish' && part.reason === 'tool-calls')) awaitingReply = true;
    if (type !== 'tool_use') continue;
    const { state, tool } = part;
    const exit = state.metadata?.exit ?? state.metadata?.metadata?.exit;
    const ok = state.status === 'completed' && (!['bash', 'shell'].includes(tool.toLowerCase()) || exit === 0);
    events.push(...toolEvents(tool, state.input, state.output, ok));
  }
  if (!messages.length || awaitingReply) throw Error('provider');
  const text = messages.pop();
  for (const message of messages) events.push({ type: 'message', text: message });
  return { session, text, events };
}

export function open({ root, env, kit }, { model, chat }) {
  const config = {
    permission: { '*': 'deny', read: 'allow', grep: 'allow', glob: 'allow', list: 'allow',
      edit: 'allow', write: 'allow', bash: 'allow', shell: 'allow', external_directory: { [kit + '/*']: 'allow' } },
    ...(chat && { agent: { build: { prompt: chat } } }),
  };
  const cliEnv = {
    ...env, OPENCODE_CONFIG: process.env.OPENCODE_CONFIG,
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_AUTOUPDATE: 'true',
    OPENCODE_DISABLE_DEFAULT_PLUGINS: 'true', XDG_CONFIG_HOME: env.HOME + '/config',
    XDG_DATA_HOME: env.HOME + '/data', XDG_STATE_HOME: env.HOME + '/state',
  };
  const vendor = model?.split('/')[0] ?? 'opencode';
  const key = vendor.toUpperCase().replaceAll('-', '_') + '_API_KEY';
  if (process.env[key]) cliEnv[key] = process.env[key];
  return {
    turn(message, session) {
      const args = ['run', '--standalone', '--format', 'json'];
      if (model) args.push('--model', model);
      if (session) args.push('--session', session);
      return parseTurn(jsonLines('opencode', [...args, message], root, cliEnv));
    },
  };
}
