import { inspect } from './fixtures.mjs';
import { probe } from './probes.mjs';
import { openAgent } from './agent.mjs';
import { prepare, scratch, discard } from './trial.mjs';
import { converse, review } from './dialogue.mjs';
import { simulate } from './simulate.mjs';

export default class Install {
  constructor({ config }) {
    this.config = config;
  }

  id() { return 'playbook-' + this.config.provider; }

  async callApi(id) {
    const dir = scratch();
    try {
      const trial = prepare(id, dir, this.config.revision);
      const agent = this.config.mode === 'live' ? await openAgent(trial, this.config) : simulate(trial);
      let dialogue;
      try {
        dialogue = await converse(trial, agent);
      } finally {
        await agent.close();
      }
      const checks = [...inspect(trial.root, id), ...await probe(trial)];
      checks.push(...review(dialogue, checks, trial));
      return { output: { turns: dialogue.turns, checks } };
    } catch (error) {
      const reason = ['authentication', 'timeout', 'provider', 'model', 'session changed', 'Missing CLI', 'Missing login',
        'Parser mismatch', 'Probe source replaced'].includes(error.message) ? error.message : 'execution error';
      return { error: 'Trial blocked: ' + reason };
    } finally {
      discard(dir);
    }
  }
}
