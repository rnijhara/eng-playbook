import { readdirSync } from 'node:fs';

export const providers = readdirSync(new URL('./providers/', import.meta.url))
  .filter(name => /^[a-z][a-z0-9-]*\.mjs$/.test(name)).map(name => name.slice(0, -4)).sort();

const chat = 'This is an interactive chat. To ask the user a question, end your turn with the question in plain text. The user can reply in the next turn.';

export async function openAgent(trial, options) {
  if (!providers.includes(options.provider)) throw Error('Unknown provider');
  const adapter = await import('./providers/' + options.provider + '.mjs');
  const { root, kit, env, prompt } = trial;
  const agent = await adapter.open({ root, kit, env, prompt }, { model: options.model, chat: options.chat ? chat : '' });
  let session;
  return {
    async turn(message) {
      const result = await agent.turn(message, session);
      if (!result.session || typeof result.text !== 'string' || !Array.isArray(result.events)) throw Error('provider');
      session ??= result.session;
      if (session !== result.session) throw Error('session changed');
      return result;
    },
    close: () => agent.close?.(),
  };
}
