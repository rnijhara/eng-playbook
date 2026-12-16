import { jsonLines, toolEvents } from '../cli.mjs';

export function parseTurn(records) {
  const tools = new Map();
  const events = [];
  for (const record of records) {
    if (!['assistant', 'user'].includes(record.type) || record.parent_tool_use_id) continue;
    for (const block of record.message.content) {
      if (record.type === 'assistant' && block.type === 'text') events.push({ type: 'message', text: block.text });
      if (block.type === 'tool_use') tools.set(block.id, block);
      if (block.type !== 'tool_result') continue;
      const tool = tools.get(block.tool_use_id);
      if (!tool) continue;
      const output = Array.isArray(block.content) ? block.content.map(c => c.text).join('\n') : block.content;
      events.push(...toolEvents(tool.name, tool.input, output, !block.is_error));
    }
  }
  const result = records.findLast(r => r.type === 'result');
  if (result?.subtype !== 'success' || result.is_error) throw Error('provider');
  return { session: result.session_id, text: result.result, events };
}

export function open({ root, env, kit }, { model, chat }) {
  const { ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL } = process.env;
  if (!ANTHROPIC_API_KEY) throw Error('Missing login');
  const tools = 'Read,Glob,Grep,Bash,Edit,Write';
  return {
    turn(message, session) {
      const args = ['-p', '--bare', '--output-format', 'stream-json', '--verbose',
        '--permission-mode', 'dontAsk', '--tools', tools, '--allowedTools', tools,
        '--add-dir', kit, '--strict-mcp-config'];
      if (model) args.push('--model', model);
      if (chat) args.push('--append-system-prompt', chat);
      if (session) args.push('--resume', session);
      return parseTurn(jsonLines('claude', [...args, '--', message], root,
        { ...env, ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }));
    },
  };
}
