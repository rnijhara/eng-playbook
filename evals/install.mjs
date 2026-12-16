import { inspect } from './fixtures.mjs';
import { probe } from './probes.mjs';
import { openAgent } from './agent.mjs';
import { prepare, scratch, discard } from './trial.mjs';
import { converse, review } from './dialogue.mjs';
import { simulate } from './simulate.mjs';

function summarizeOutput(turns, checks) {
  const trace = turns.map((turn, i) => {
    const steps = turn.trace.join(', ') || 'none';
    const replies = turn.replies.length ? ' -> ' + turn.replies.join(', ') : '';
    return `${i + 1}: ${steps}${replies}`;
  }).join(' | ');
  const passed = checks.filter(c => c.pass === true).length;
  const issues = checks.filter(c => c.pass !== true)
    .map(c => `${c.pass === null ? 'UNVERIFIED' : 'FAIL'} ${c.name}: ${c.detail}`);
  const summary = `${passed}/${checks.length} checks passed`;
  return [
    trace ? `Turns (${turns.length}): ${trace}` : 'Turns: 0',
    issues.length ? `${summary}\n${issues.join('\n')}` : summary,
  ].join('\n');
}

export default class Install {
  constructor(options = {}) {
    this.config = { mode: 'simulate', provider: 'scripted', ...options.config };
  }

  id() {
    const suffix = this.config.mode === 'live' && this.config.model ? ':' + this.config.model : '';
    return 'playbook-' + this.config.provider + suffix;
  }

  async callApi(prompt, context) {
    const id = context?.vars?.id ?? prompt;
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
      return {
        output: summarizeOutput(dialogue.turns, checks),
        metadata: { turns: dialogue.turns, checks },
      };
    } catch (error) {
      const reason = ['authentication', 'timeout', 'provider', 'model', 'session changed', 'Missing CLI', 'Missing login',
        'Parser mismatch', 'Probe source replaced'].includes(error.message) ? error.message : 'execution error';
      return { error: 'Trial blocked: ' + reason };
    } finally {
      discard(dir);
    }
  }
}
